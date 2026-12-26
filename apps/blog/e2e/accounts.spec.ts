import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, type Page } from '@playwright/test';
import es from '../messages/es.json';
import { test } from './arrived';
import { address, codeOf, fixtures, grantRole, grantRoleToExisting, mailsAfter, makeWriter, outboxMark, requestCode, signIn, signInOnThisPage, standInDir, waitForMail, withDb } from './support';

const origin = (baseURL: string | undefined) => ({ Origin: new URL(baseURL ?? '').origin });
const captcha = { 'x-captcha-response': 'stand-in-captcha-token' };
// Text assertions on streamed content stay inside <main>: while React reveals a Suspense boundary the same text also sits in a hidden
// container at the end of <body>, and getByText (unlike getByRole) counts hidden elements, so strict mode would fail on the copy

test.describe('sign-in', () => {
  test('the page fits the screen and is in Spanish', async ({ page }) => {
    const response = await page.goto('/es/blog/entrar');
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1, name: es.SignIn.title })).toBeVisible();
    await expect(page.getByRole('textbox', { name: es.SignIn.fields.email.label })).toBeVisible();
    await expect(page.getByRole('button', { name: es.SignIn.sendCode })).toBeEnabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    // A page for the people who run the blog is never listed, whatever the site-wide switch says
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    // Google is off here (no keys): the button is not offered
    await expect(page.getByRole('button', { name: es.SignIn.google })).toHaveCount(0);
  });

  test('a six-digit code from the mail signs in and returns to where the person was', async ({ page }, info) => {
    const email = address(info, 'signin');
    await signIn(page, email, '/es/blog/cuenta');
    await expect(page.getByRole('heading', { level: 1, name: es.Account.title })).toBeVisible();
    await expect(page.getByRole('main').getByText(email)).toBeVisible();
    await expect(page.getByRole('main').getByText(es.Account.roles.reader)).toBeVisible();
    const cookies = await page.context().cookies();
    const session = cookies.find(({ name }) => name === 'ruta-opta.session_token');
    expect(session, 'the session cookie carries the app prefix').toBeTruthy();
    expect(session).toMatchObject({ httpOnly: true, path: '/', sameSite: 'Lax' });
  });

  test('"Entrar" leads to a person\'s own page, on signing in and when already in: a reader to the account, a contributor to the desk', async ({ page }, info) => {
    const reader = address(info, 'returner');
    await signIn(page, reader);
    await expect(page).toHaveURL(/\/es\/blog\/cuenta$/);
    await page.goto('/es/blog');
    // The header knows who is in: it leads there itself and no longer offers a way in (account-link.tsx)
    await expect(page.getByRole('banner').getByRole('link', { name: es.SiteShell.signIn, exact: true })).toHaveCount(0);
    await page.getByRole('banner').getByRole('link', { name: es.Account.title, exact: true }).click();
    await page.waitForURL('**/es/blog/cuenta');
    await expect(page.getByRole('main').getByText(reader)).toBeVisible();
    // The account page is never listed either
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    // A ?next= does not hold someone already in on the sign-in page
    await page.goto('/es/blog/entrar?next=%2Fes%2Fblog');
    await page.waitForURL('**/es/blog/cuenta');

    const writer = address(info, 'columnist');
    await makeWriter(writer, 'contributor', `Columnist ${info.project.name}`);
    await page.context().clearCookies();
    await signIn(page, writer);
    await expect(page).toHaveURL(/\/es\/blog\/escritorio$/);
    await page.goto('/es/blog/entrar');
    await page.waitForURL('**/es/blog/escritorio');
    await expect(page.getByRole('heading', { level: 1, name: es.Desk.posts })).toBeVisible();
    // The desk has its own bar: nobody there needs a way in
    await expect(page.getByRole('link', { name: es.SiteShell.signIn, exact: true })).toHaveCount(0);
  });

  // A slow phone shows the form long before the scripts that run it: what is typed and pressed then must count. Held back, the scripts stand for that moment every time
  const holdScripts = async (page: Page) => {
    const held: (() => void)[] = [];
    let holding = true;
    await page.route('**/blog-static/_next/static/**/*.js', async (route) => {
      if (holding) await new Promise<void>((resolve) => held.push(resolve));
      await route.continue();
    });

    return () => {
      holding = false;
      held.forEach((release) => release());
    };
  };

  test('an address typed before the page has its scripts stays in the field, and Enter sends it', async ({ page }, info) => {
    const email = address(info, 'typist');
    const mark = outboxMark();
    const release = await holdScripts(page);
    await page.goto('/es/blog/entrar', { waitUntil: 'commit' });
    const field = page.getByRole('textbox', { name: es.SignIn.fields.email.label });
    await field.fill(email);
    release();
    // React has the field once it gives it a handler
    await expect.poll(() => field.evaluate((input) => Object.keys(input).some((key) => key.startsWith('__reactProps')))).toBe(true);
    await page.waitForLoadState('load');
    await expect(field).toHaveValue(email);
    await field.press('Enter');
    await expect(page.getByRole('textbox', { name: 'Dígito 1 de 6' })).toBeVisible();
    await waitForMail(email, mark);
  });

  test('Enter before the page has its scripts is kept: the code is sent once, the address never reaches the URL, and the way back is not lost', async ({ page }, info) => {
    const email = address(info, 'hasty');
    const mark = outboxMark();
    const urls: string[] = [];
    page.on('request', (request) => urls.push(request.url()));
    const release = await holdScripts(page);
    await page.goto('/es/blog/entrar?next=%2Fes%2Fblog%2Fcuenta', { waitUntil: 'commit' });
    const field = page.getByRole('textbox', { name: es.SignIn.fields.email.label });
    await field.fill(email);
    await field.press('Enter');
    // Nothing seems to happen, so it is pressed again
    await field.press('Enter');
    release();
    const first = page.getByRole('textbox', { name: 'Dígito 1 de 6' });
    await expect(first).toBeVisible();
    const code = codeOf(await waitForMail(email, mark));
    expect(urls.filter((url) => url.endsWith('/email-otp/send-verification-otp'))).toHaveLength(1);
    await first.pressSequentially(code);
    await page.waitForURL('**/es/blog/cuenta');
    expect(urls.filter((url) => /[?&]email=/.test(url))).toEqual([]);
  });

  // The addresses a code was asked for, each answered as sent
  const askedFor = async (page: Page) => {
    const asked: string[] = [];
    await page.route('**/api/auth/email-otp/send-verification-otp', async (route) => {
      asked.push(String(route.request().postDataJSON().email));
      await route.fulfill({ json: { success: true } });
    });

    return asked;
  };

  test('an address corrected after an Enter that came before the scripts is not the one that was pressed: nothing goes out until Enter again', async ({ page }) => {
    const asked = await askedFor(page);
    const release = await holdScripts(page);
    await page.goto('/es/blog/entrar', { waitUntil: 'commit' });
    const field = page.getByRole('textbox', { name: es.SignIn.fields.email.label });
    await field.fill('ana@gmial.example.test');
    await field.press('Enter');
    await field.fill('ana@example.test');
    release();
    await page.waitForLoadState('load');
    // React runs what it kept once the form is its own, and takes it off its list
    await expect.poll(() => page.evaluate(() => (document as unknown as { $$reactFormReplay?: unknown[] }).$$reactFormReplay?.length)).toBe(0);
    await expect(field).toHaveValue('ana@example.test');
    expect(asked).toEqual([]);
    await field.press('Enter');
    await expect(page.getByText(es.SignIn.code.sent.replace('{email}', 'ana@example.test'))).toBeVisible();
    expect(asked).toEqual(['ana@example.test']);
  });

  // Cloudflare's widget, answering when the test says so. The server's stand-in takes only its own token
  const sheetWithCaptcha = async (page: Page) => {
    await page.route('**/api/auth/sign-in-options', (route) => route.fulfill({ json: { google: false, email: true, captcha: { kind: 'turnstile', siteKey: 'a-site-key' } } }));
    await page.route('https://challenges.cloudflare.com/**', (route) =>
      route.fulfill({ contentType: 'text/javascript', body: "window.turnstile = { render: (_, options) => { window.answer = options.callback; window.fail = options['error-callback']; return 'widget'; }, reset: () => {}, remove: () => {} }" }),
    );
    await page.goto(`/es/blog/${fixtures.posts.first}`);
    await page.getByRole('button', { name: es.Reactions.label }).click();
    const sheet = page.getByRole('dialog', { name: es.SignIn.sheetTitle });
    await expect(sheet.getByText(es.SignIn.captcha.checking)).toBeVisible();
    await page.waitForFunction(() => 'answer' in window);

    return {
      sheet,
      field: sheet.getByRole('textbox', { name: es.SignIn.fields.email.label }),
      answer: (token = captcha['x-captcha-response']) => page.evaluate((given) => (window as unknown as { answer: (token: string) => void }).answer(given), token),
      fail: () => page.evaluate(() => (window as unknown as { fail: () => void }).fail()),
    };
  };

  test('Enter before the captcha has answered is kept, and what the server refuses leaves the address in the field', async ({ page }, info) => {
    const email = address(info, 'waiting');
    const { sheet, field, answer } = await sheetWithCaptcha(page);
    await field.fill(email);
    await field.press('Enter');
    const mark = outboxMark();

    await page.route('**/api/auth/email-otp/send-verification-otp', (route) => route.fulfill({ status: 429, json: {} }), { times: 1 });
    await answer();
    await expect(sheet.getByRole('alert').filter({ hasText: es.SignIn.errors.tooMany })).toBeVisible();
    await expect(field).toHaveValue(email);
    await field.press('Enter');
    await answer();
    await expect(sheet.getByRole('textbox', { name: 'Dígito 1 de 6' })).toBeVisible();
    await waitForMail(email, mark);
  });

  test('an address corrected while the captcha answers is the only one a code goes to', async ({ page }) => {
    const asked = await askedFor(page);
    const { sheet, field, answer } = await sheetWithCaptcha(page);
    await field.fill('ana@gmial.example.test');
    await field.press('Enter');
    const button = sheet.getByRole('button', { name: es.SignIn.sendCode });
    await expect(button).toBeDisabled();
    await field.fill('ana@example.test');
    // The press was for the other address: the button waits for one of its own
    await expect(button).toBeEnabled();
    await answer();
    await expect(sheet.getByText(es.SignIn.captcha.checking)).toHaveCount(0);
    await expect(field).toHaveValue('ana@example.test');
    expect(asked).toEqual([]);
    await field.press('Enter');
    await expect(sheet.getByText(es.SignIn.code.sent.replace('{email}', 'ana@example.test'))).toBeVisible();
    expect(asked).toEqual(['ana@example.test']);
  });

  test('a captcha that failed ends the press: a token that comes later sends nothing by itself', async ({ page }) => {
    const asked = await askedFor(page);
    const { sheet, field, answer, fail } = await sheetWithCaptcha(page);
    await field.fill('ana@example.test');
    await field.press('Enter');
    await fail();
    await expect(sheet.getByRole('alert').filter({ hasText: es.SignIn.captcha.failed })).toBeVisible();
    const button = sheet.getByRole('button', { name: es.SignIn.sendCode });
    await expect(button).toBeDisabled();
    await answer();
    await expect(button).toBeEnabled();
    await expect(field).toHaveValue('ana@example.test');
    expect(asked).toEqual([]);
    await field.press('Enter');
    await expect(sheet.getByRole('textbox', { name: 'Dígito 1 de 6' })).toBeVisible();
    expect(asked).toEqual(['ana@example.test']);
  });

  test('one press sends one request, though the captcha renews its token while the request is on its way', async ({ page }, info) => {
    const email = address(info, 'waiting');
    const { sheet, field, answer } = await sheetWithCaptcha(page);
    const sent: string[] = [];
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/api/auth/email-otp/send-verification-otp', async (route) => {
      sent.push(route.request().headers()['x-captcha-response'] ?? '');
      await held;
      await route.fulfill({ json: { success: true } });
    });
    await field.fill(email);
    await field.press('Enter');
    await answer();
    await expect.poll(() => sent.length).toBe(1);
    // The address on its way is the one in sight until the answer comes
    await expect(field).not.toBeEditable();
    await answer('a-renewed-token');
    await answer('and-renewed-again');
    await expect(field).not.toBeEditable();
    release();
    await expect(sheet.getByRole('textbox', { name: 'Dígito 1 de 6' })).toBeVisible();
    expect(sent).toEqual([captcha['x-captcha-response']]);
    // The next press is a request of its own
    await answer('for-the-second-code');
    await sheet.getByRole('button', { name: es.SignIn.code.resend }).click();
    await expect.poll(() => sent).toEqual([captcha['x-captcha-response'], 'for-the-second-code']);
  });

  test('an address with capitals is stored lowercase, and only hashes and nothing about the browser are kept', async ({ page }, info) => {
    const email = address(info, 'capitals');
    await page.goto('/es/blog/entrar');
    await signInOnThisPage(page, email.replace(/^[a-z]/, (letter) => letter.toUpperCase()).replace('@example', '@Example'));
    await page.waitForURL('**/es/blog/cuenta');
    await withDb(async (db) => {
      const user = await db.query('select id, email, name, image, role, email_verified from users where email = $1', [email]);
      expect(user.rows).toEqual([expect.objectContaining({ email, name: '', image: null, role: 'reader', email_verified: true })]);
      const sessions = await db.query('select ip_address, user_agent from sessions where user_id = $1', [user.rows[0].id]);
      expect(sessions.rowCount).toBeGreaterThan(0);
      expect(sessions.rows.every((row) => row.ip_address === null && row.user_agent === null)).toBe(true);
      // The one-time code's identifier is a hash, so the address is not readable from the table
      const verifications = await db.query('select identifier, value from verifications');
      expect(verifications.rows.some((row) => /@|example\.test/.test(`${row.identifier}${row.value}`))).toBe(false);
    });
  });

  test('a wrong code is refused and the person can ask for another', async ({ page }, info) => {
    const email = address(info, 'wrongcode');
    await page.goto('/es/blog/entrar');
    const code = await requestCode(page, email);
    const wrong = code === '000000' ? '111111' : '000000';
    await page.getByRole('textbox', { name: 'Dígito 1 de 6' }).pressSequentially(wrong);
    await expect(page.getByRole('alert').filter({ hasText: es.SignIn.code.wrong })).toBeVisible();
    await expect(page).toHaveURL(/\/entrar$/);
    const mark = outboxMark();
    await page.getByRole('button', { name: es.SignIn.code.resend }).click();
    await waitForMail(email, mark);
  });

  test('an address that is not on the allowlist sees the same screen, gets no mail and no account', async ({ page }, info) => {
    const stranger = address(info, 'stranger');
    const mark = outboxMark();
    await page.goto('/es/blog/entrar');
    await page.getByRole('textbox', { name: es.SignIn.fields.email.label }).fill(stranger);
    await page.getByRole('textbox', { name: es.SignIn.fields.email.label }).press('Enter');
    await expect(page.getByRole('textbox', { name: 'Dígito 1 de 6' })).toBeVisible();
    // Give a mailer that was wrongly called time to write
    await page.waitForTimeout(1500);
    expect(mailsAfter(stranger, mark)).toEqual([]);
    await withDb(async (db) => {
      expect((await db.query('select 1 from users where email = $1', [stranger])).rowCount).toBe(0);
    });
    await page.getByRole('textbox', { name: 'Dígito 1 de 6' }).pressSequentially('123456');
    await expect(page.getByRole('alert').filter({ hasText: es.SignIn.code.wrong })).toBeVisible();
    await withDb(async (db) => {
      expect((await db.query('select 1 from users where email = $1', [stranger])).rowCount).toBe(0);
    });
  });

  test('sending a code needs the captcha, and the routes this app does not use are closed', async ({ request, baseURL }, info) => {
    const email = address(info, 'signin');
    const body = { email, type: 'sign-in' };
    const none = await request.post('/api/auth/email-otp/send-verification-otp', { data: body, headers: origin(baseURL) });
    expect(none.status()).toBe(403);
    const wrong = await request.post('/api/auth/email-otp/send-verification-otp', { data: body, headers: { ...origin(baseURL), 'x-captcha-response': 'not-the-token' } });
    expect(wrong.status()).toBe(403);
    const social = await request.post('/api/auth/sign-in/social', { data: { provider: 'google', callbackURL: '/es/blog' }, headers: origin(baseURL) });
    expect(social.status()).toBe(403);
    for (const path of ['/email-otp/verify-email', '/email-otp/check-verification-otp', '/email-otp/reset-password', '/update-user', '/delete-user', '/link-social', '/unlink-account']) {
      const closed = await request.post(`/api/auth${path}`, { data: {}, headers: { ...origin(baseURL), ...captcha } });
      expect(closed.status(), path).toBe(404);
    }
    // Changing the address is off in Better Auth's own settings: it answers that, and not with a success
    expect((await request.post('/api/auth/change-email', { data: { newEmail: address(info, 'stranger') }, headers: { ...origin(baseURL), ...captcha } })).ok()).toBe(false);
  });

  test('a role in the sign-in request is ignored', async ({ request, baseURL }, info) => {
    const email = address(info, 'injection');
    const mark = outboxMark();
    const sent = await request.post('/api/auth/email-otp/send-verification-otp', { data: { email, type: 'sign-in' }, headers: { ...origin(baseURL), ...captcha } });
    expect(sent.ok()).toBe(true);
    const code = (await waitForMail(email, mark)).text.match(/\n(\d{6})\n/)?.[1];
    const signedIn = await request.post('/api/auth/sign-in/email-otp', { data: { email, otp: code, role: 'admin' }, headers: origin(baseURL) });
    expect(signedIn.ok()).toBe(true);
    expect((await signedIn.json()).user.role).toBe('reader');
    await withDb(async (db) => {
      expect((await db.query('select role from users where email = $1', [email])).rows[0].role).toBe('reader');
    });
  });
});

test.describe('the team and its invitations', () => {
  test.describe.configure({ mode: 'serial' });

  test('the team page is closed to readers and to people who are not signed in', async ({ page }, info) => {
    await page.goto('/es/blog/escritorio/equipo');
    await page.waitForURL(/\/es\/blog\/entrar\?next=/);
    await signInOnThisPage(page, address(info, 'viewer'));
    await page.waitForURL('**/es/blog/escritorio/equipo');
    // A reader sees what anyone sees at a path that does not exist
    await expect(page.getByRole('heading', { level: 1, name: es.Team.title })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: es.NotFound.title })).toBeVisible();
  });

  test('an admin made by the script invites someone by e-mail and role; the link is enough to make an account, with any address', async ({ page, browser, baseURL }, info) => {
    const admin = address(info, 'admin');
    // On no list: without the invitation this address could not have an account
    const newcomer = address(info, 'newcomer');
    const invitedAs = address(info, 'invitee');
    const displayName = `Writer ${info.project.name}`;
    const handle = `writer-${info.project.name}`;

    // The script is the only way to make an admin; the row it creates has an address nobody has proven yet, and signing in must still work
    grantRole(admin, 'admin');
    await signIn(page, admin, '/es/blog/escritorio/equipo');
    await expect(page.getByRole('heading', { level: 1, name: es.Team.title })).toBeVisible();

    const mark = outboxMark();
    await page.getByRole('textbox', { name: es.Team.form.email }).fill(invitedAs);
    await page.getByRole('button', { name: es.Team.form.submit }).click();
    await expect(page.getByRole('status').filter({ hasText: invitedAs })).toBeVisible();
    await expect(page.getByRole('region', { name: es.Team.list.title }).getByText(invitedAs)).toBeVisible();

    const mail = await waitForMail(invitedAs, mark);
    const mailed = mail.text.match(/https?:\/\/\S+\/es\/blog\/invitacion\/[\w-]+/)?.[0] ?? '';
    expect(mailed).toContain(`${baseURL}/es/blog/invitacion/`);
    await withDb(async (db) => {
      const row = await db.query('select token_hash, email from invites where email = $1', [invitedAs]);
      expect(row.rows[0].token_hash).toMatch(/^[0-9a-f]{64}$/);
      expect(mailed.endsWith(row.rows[0].token_hash)).toBe(false);
      expect(JSON.stringify((await db.query('select data from audit_events where action = $1', ['invite.created'])).rows)).not.toContain('example.test');
    });

    // "Copy link" gives a new one and ends the one before it: only the hash of a link is kept
    await page.getByRole('button', { name: es.Team.list.linkLabel.replace('{email}', invitedAs) }).click();
    const copied = page.getByRole('textbox', { name: es.Team.link.renewed });
    await expect(copied).toHaveValue(/\/es\/blog\/invitacion\//);
    const link = await copied.inputValue();
    expect(link).not.toBe(mailed);

    const guest = await browser.newContext({ baseURL });
    const guestPage = await guest.newPage();
    await guestPage.goto(mailed);
    await expect(guestPage.getByRole('main').getByText(es.Invite.unavailable)).toBeVisible();
    const response = await guestPage.goto(link);
    expect(response?.headers()['referrer-policy']).toBe('strict-origin');
    // The rule for the invitation did not replace the site-wide one: the link, whose path is a secret, is never indexed
    expect(response?.headers()['x-robots-tag']).toContain('noindex');
    // Who it was meant for is not shown to whoever holds the link
    await expect(guestPage.getByRole('main').getByText(invitedAs)).toHaveCount(0);
    await signInOnThisPage(guestPage, newcomer);

    // The account that will accept is on the screen before anything is confirmed, with the @ the name gives
    await expect(guestPage.getByRole('main').getByText(newcomer)).toBeVisible();
    const accept = guestPage.getByRole('button', { name: es.Invite.accept });
    await expect(accept).toBeDisabled();
    await guestPage.getByRole('textbox', { name: es.Byline.label }).fill(displayName);
    await expect(guestPage.getByText(es.Byline.handle.replace('{handle}', handle))).toBeVisible();
    await accept.click();
    await guestPage.waitForURL('**/es/blog/escritorio/nuevo');
    await expect(guestPage.getByRole('textbox', { name: es.Editor.title.label })).toBeFocused();

    await guestPage.goto('/es/blog/cuenta');
    await expect(guestPage.getByRole('main').getByText(es.Account.roles.contributor)).toBeVisible();
    await expect(guestPage.getByRole('main').getByText(`${displayName} (@${handle})`)).toBeVisible();
    await withDb(async (db) => {
      const user = await db.query('select id, role from users where email = $1', [newcomer]);
      expect(user.rows[0].role).toBe('contributor');
      expect((await db.query('select 1 from authors where user_id = $1 and handle = $2', [user.rows[0].id, handle])).rowCount).toBe(1);
    });

    // The link works once
    await guestPage.goto(link);
    await expect(guestPage.getByRole('main').getByText(es.Invite.unavailable)).toBeVisible();

    // The contributor does not see the team page
    await guestPage.goto('/es/blog/escritorio/equipo');
    await expect(guestPage.getByRole('heading', { name: es.NotFound.title })).toBeVisible();

    // Deleting the account removes the person, and leaves nothing that names them where they were invited
    await guestPage.goto('/es/blog/cuenta');
    await guestPage.getByRole('button', { name: es.Account.delete.open }).click();
    await guestPage.getByRole('button', { name: es.Account.delete.confirm }).click();
    await guestPage.waitForURL('**/es/blog/cuenta?deleted=1');
    await expect(guestPage.getByRole('main').getByText(es.Account.delete.done)).toBeVisible();
    await withDb(async (db) => {
      expect((await db.query('select 1 from users where email = $1', [newcomer])).rowCount).toBe(0);
      expect((await db.query('select 1 from sessions s join users u on u.id = s.user_id where u.email = $1', [newcomer])).rowCount).toBe(0);
      // No byline had been published, and nothing refers to the profile: it is gone and the handle is free
      expect((await db.query('select 1 from authors where handle = $1', [handle])).rowCount).toBe(0);
      expect((await db.query('select 1 from invites where email = any($1)', [[newcomer, invitedAs]])).rowCount).toBe(0);
      const events = await db.query("select data from audit_events where action = 'account.deleted'");
      expect(JSON.stringify(events.rows)).not.toMatch(/example\.test|writer-/);
    });
    await guest.close();
  });

  test('without a valid token an address outside the list still gets no code and no account', async ({ request, baseURL }, info) => {
    const email = address(info, 'stranger');
    const mark = outboxMark();
    for (const token of [randomBytes(32).toString('base64url'), 'short', '']) {
      const sent = await request.post('/api/auth/email-otp/send-verification-otp', { data: { email, type: 'sign-in' }, headers: { ...origin(baseURL), ...captcha, 'x-invite-token': token } });
      expect(sent.ok()).toBe(true);
    }
    expect(mailsAfter(email, mark)).toEqual([]);
    await withDb(async (db) => expect((await db.query('select 1 from users where email = $1', [email])).rowCount).toBe(0));
  });

  test('the invitation page: the button waits for hydration, and a form the browser posts by itself reaches the server with the site\'s own origin', async ({ browser, baseURL, page }, info) => {
    const invitee = address(info, 'latecomer');
    const name = `Late ${info.project.name}`;
    const token = randomBytes(32).toString('base64url');
    // An invitation from before the redesign, with the name the inviter chose: it is what the form suggests
    await withDb((db) =>
      db.query("insert into invites (id, email, role, handle, display_name, token_hash, expires_at) values (gen_random_uuid(), $1, 'contributor', 'old-handle', $2, $3, now() + interval '1 day')", [
        invitee,
        name,
        createHash('sha256').update(token).digest('hex'),
      ]),
    );
    await signIn(page, invitee, '/es/blog/cuenta');
    // The sheet signs in with a full navigation, so the page is on screen as plain HTML before its scripts have loaded and hydrated it (a slow phone, a
    // busy server). Holding the scripts back stands for that moment, every time
    const early = await browser.newContext({ baseURL, storageState: await page.context().storageState() });
    await early.route('**/blog-static/_next/static/**/*.js', (route) => route.abort());
    const bytes = await early.newPage();
    const referers: Promise<string | null>[] = [];
    bytes.on('request', (request) => referers.push(request.headerValue('referer')));
    const arrival = await bytes.goto(`/es/blog/invitacion/${token}`);
    expect(arrival?.status()).toBe(200);
    // A press now would post the form without the page's handler, which could not say what went wrong
    await expect(bytes.getByRole('button', { name: es.Invite.accept })).toBeDisabled();
    // What the browser does by itself (Enter, a password manager, an extension) puts "Origin: null" on a form post when the page sends no Referer, and Next
    // refuses a Server Action from an origin that is not the site's; the invitation page's policy keeps the origin and drops the path
    await bytes.evaluate(() => document.querySelector('form')?.requestSubmit());
    await bytes.waitForURL('**/es/blog/escritorio/nuevo');
    await withDb(async (db) => {
      expect((await db.query('select 1 from authors a join users u on u.id = a.user_id where u.email = $1 and a.handle = $2', [invitee, `late-${info.project.name}`])).rowCount).toBe(1);
      expect((await db.query('select 1 from invites where email = $1 and accepted_at is not null', [invitee])).rowCount).toBe(1);
    });
    // What the policy is for: the token is in the path, and no request the page made, the form's own included, sent that path as its Referer
    const sent = (await Promise.all(referers)).filter((referer): referer is string => referer !== null);
    expect(sent.length).toBeGreaterThan(0);
    expect(sent.some((referer) => referer.includes(token))).toBe(false);
    await early.close();
  });

  test('the script raises a person who signed in once, and stops for an address with no account unless told to make one', async ({ page }, info) => {
    // Without --precreate an address nobody signed in with gets nothing: a row made in advance could only be entered with the e-mailed code
    const stranger = address(info, 'stranger');
    expect(() => grantRoleToExisting(stranger, 'admin')).toThrow();
    await withDb(async (db) => expect((await db.query('select 1 from users where email = $1', [stranger])).rowCount).toBe(0));

    // The production order: sign in once (a reader), then the script raises the existing row
    const founder = address(info, 'founder');
    await signIn(page, founder);
    grantRoleToExisting(founder, 'admin');
    await page.goto('/es/blog/escritorio/equipo');
    await expect(page.getByRole('heading', { level: 1, name: es.Team.title })).toBeVisible();
  });

  test('an editor can invite contributors and nobody else', async ({ page }, info) => {
    const editor = address(info, 'editor');
    grantRole(editor, 'editor');
    await signIn(page, editor, '/es/blog/escritorio/equipo');
    await expect(page.getByRole('heading', { level: 1, name: es.Team.title })).toBeVisible();
    await page.getByRole('combobox', { name: es.Team.form.role }).click();
    await expect(page.getByRole('option')).toHaveText([es.Team.roles.contributor]);
    // Nor changes anybody's role: that is an admin's
    await expect(page.getByRole('button', { name: /^Quitar del equipo/ })).toHaveCount(0);
  });
});

// What deleting an account does to the author profile depends on what refers to it. The unreferenced profile is covered above
test.describe('deleting an account that has an author profile in use', () => {
  // Ids are made by the app, not the database, so the rows below bring their own
  const seed = async (userEmail: string, handle: string, published: boolean) =>
    withDb(async (db) => {
      const user = (await db.query('select id from users where email = $1', [userEmail])).rows[0].id;
      const author = (await db.query("insert into authors (id, user_id, handle, display_name, bio) values (gen_random_uuid(), $1, $2, 'Public Name', 'A short bio') returning id", [user, handle])).rows[0].id;
      const post = (
        await db.query(
          "insert into posts (id, locale, status, format, title, summary, created_by_id, draft_taxonomy) values (gen_random_uuid(), 'es', 'draft', 'story', 'A title', 'A summary', $1, jsonb_build_object('authorIds', jsonb_build_array($2::text), 'termIds', '[]'::jsonb, 'primaryTopicId', null)) returning id",
          [user, author],
        )
      ).rows[0].id;
      await db.query('insert into post_authors (post_id, author_id, position) values ($1, $2, 0)', [post, author]);
      if (published) {
        const revision = (
          await db.query(
            "insert into post_revisions (id, post_id, kind, title, summary, body, format, taxonomy, created_by_id) values (gen_random_uuid(), $1, 'published', 'A title', 'A summary', '{\"type\":\"doc\",\"content\":[]}', 'story', jsonb_build_object('authorIds', jsonb_build_array($2::text), 'termIds', '[]'::jsonb, 'primaryTopicId', null), $3) returning id",
            [post, author, user],
          )
        ).rows[0].id;
        await db.query("update posts set status = 'published', slug = $2, published_revision_id = $3, first_published_at = now(), last_published_at = now() where id = $1", [post, handle, revision]);
      }
      return { author, post };
    });

  const deleteThroughThePage = async (page: Page, email: string) => {
    await signIn(page, email, '/es/blog/cuenta');
    await page.getByRole('button', { name: es.Account.delete.open }).click();
    await page.getByRole('button', { name: es.Account.delete.confirm }).click();
    await page.waitForURL('**/es/blog/cuenta?deleted=1');
  };

  test('a profile that only a draft names is scrubbed, and keeps its handle', async ({ page }, info) => {
    const email = address(info, 'drafter');
    const handle = `e2e-${info.project.name}-drafter`;
    grantRole(email, 'contributor');
    const { author, post } = await seed(email, handle, false);
    await deleteThroughThePage(page, email);
    await withDb(async (db) => {
      expect((await db.query('select 1 from users where email = $1', [email])).rowCount).toBe(0);
      expect((await db.query('select user_id, handle, display_name, bio, avatar_media_id, retired_at is not null as retired from authors where id = $1', [author])).rows).toEqual([
        { user_id: null, handle, display_name: handle, bio: '', avatar_media_id: null, retired: true },
      ]);
      // The draft stays, without a creator, and its byline still resolves
      expect((await db.query('select created_by_id from posts where id = $1', [post])).rows).toEqual([{ created_by_id: null }]);
      expect((await db.query('select 1 from post_authors where post_id = $1 and author_id = $2', [post, author])).rowCount).toBe(1);
    });
  });

  test('a published byline stays as it was published, detached from the account', async ({ page }, info) => {
    const email = address(info, 'bylined');
    const handle = `e2e-${info.project.name}-bylined`;
    grantRole(email, 'contributor');
    const { author, post } = await seed(email, handle, true);
    await deleteThroughThePage(page, email);
    await withDb(async (db) => {
      expect((await db.query('select 1 from users where email = $1', [email])).rowCount).toBe(0);
      expect((await db.query('select user_id, handle, display_name, bio, retired_at is not null as retired from authors where id = $1', [author])).rows).toEqual([
        { user_id: null, handle, display_name: 'Public Name', bio: 'A short bio', retired: false },
      ]);
      expect((await db.query("select status, created_by_id from posts where id = $1", [post])).rows).toEqual([{ status: 'published', created_by_id: null }]);
      expect((await db.query('select 1 from post_authors where post_id = $1 and author_id = $2', [post, author])).rowCount).toBe(1);
    });
  });
});

// What leaves with an account is the person's uploads that no published post shows. Their draft loses them, the objects go (private variants and any
// copy), and the account is deleted only after that was written down
test.describe('deleting an account that has an upload', () => {
  test('an upload that only a draft shows is deleted with the account, and the draft no longer has it', async ({ page }, info) => {
    const email = address(info, 'departing');
    grantRole(email, 'contributor');
    const mediaId = randomUUID();
    const postId = randomUUID();
    const keys = [640, 1280].flatMap((width) => ['webp', 'jpg'].map((extension) => `staged/${mediaId}/${width}.${extension}`));
    for (const key of keys) {
      const file = join(standInDir, 'storage', key);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, 'x');
    }
    await withDb(async (db) => {
      const user = (await db.query('select id from users where email = $1', [email])).rows[0].id;
      const variants = keys.map((key) => ({ key, width: Number(key.split('/')[2]?.split('.')[0]), height: 100, format: key.endsWith('webp') ? 'webp' : 'jpeg', bytes: 1 }));
      await db.query("insert into media_assets (id, owner_user_id, kind, status, variants, width, height, alt) values ($1, $2, 'upload', 'ready', $3, 1280, 720, 'A hill at dusk')", [mediaId, user, JSON.stringify(variants)]);
      const body = { type: 'doc', content: [{ type: 'image', attrs: { mediaId, alt: 'A hill at dusk', width: 1280, height: 720 } }] };
      await db.query("insert into posts (id, title, summary, body, cover_media_id, created_by_id) values ($1, 'A draft with a picture', 'Only a draft shows it.', $2, $3, $4)", [postId, JSON.stringify(body), mediaId, user]);
    });
    await signIn(page, email, '/es/blog/cuenta');
    await page.getByRole('button', { name: es.Account.delete.open }).click();
    await page.getByRole('button', { name: es.Account.delete.confirm }).click();
    await page.waitForURL('**/es/blog/cuenta?deleted=1');

    expect(keys.some((key) => existsSync(join(standInDir, 'storage', key)))).toBe(false);
    await withDb(async (db) => {
      expect((await db.query('select 1 from users where email = $1', [email])).rowCount).toBe(0);
      expect((await db.query('select deleted_at is not null as deleted from media_assets where id = $1', [mediaId])).rows).toEqual([{ deleted: true }]);
      const draft = (await db.query('select body, cover_media_id from posts where id = $1', [postId])).rows[0];
      expect(JSON.stringify(draft.body)).not.toContain(mediaId);
      expect(draft.cover_media_id).toBeNull();
      expect((await db.query('select count(*)::int as n from media_cleanup where $1 = any(media_ids)', [mediaId])).rows[0].n).toBe(0);
    });
  });
});
