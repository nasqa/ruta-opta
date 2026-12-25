import type { Page, TestInfo } from '@playwright/test';
import es from '../messages/es.json';
import { expect, fixtures, grantRole, makeWriter, signIn, test } from './support';

// The last link of a reader's page. The page is the same cached HTML for everyone and says "Entrar"; once it has loaded it asks /api/auth/viewer who is
// there. The colour scheme has no part in it: it runs on the light pair (one person per test and project, on no other spec's list)
test.beforeEach(({}, info) => test.skip(info.project.name.endsWith('dark'), 'the same in both schemes'));

const person = (info: TestInfo, name: string) => `${info.project.name}-header-${name}@example.test`;
const wayIn = (page: Page, name: string) => page.getByRole('banner').getByRole('link', { name, exact: true });
const answered = (page: Page) => page.waitForResponse('**/api/auth/viewer');
const readerPages = ['/es/blog', `/es/blog/${fixtures.posts.cover}`, `/es/blog/@${fixtures.authors.lena}`, `/es/blog/tema/${fixtures.topics.learning}`, `/es/blog/territorio/${fixtures.territories.valle}`];

test('with no session it says "Entrar", asks once and keeps nothing in the browser', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (request) => request.url().includes('/api/') && asked.push(new URL(request.url()).pathname));
  const answer = answered(page);
  await page.goto('/es/blog');
  const response = await answer;
  expect(response.headers()['cache-control']).toBe('private, no-store');
  expect(response.headers()['set-cookie']).toBeUndefined();
  expect(await response.json()).toEqual({ viewer: 'none' });
  await expect(wayIn(page, es.SiteShell.signIn)).toHaveAttribute('href', '/es/blog/entrar');
  expect(asked).toEqual(['/api/auth/viewer']);
  expect(await page.context().cookies()).toEqual([]);
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
});

test('for someone who writes it leads to the desk, on every reader page, without moving the line, and the page itself stays the shared one', async ({ page, baseURL }, info) => {
  const writer = person(info, 'writer');
  await makeWriter(writer, 'contributor', `Header ${info.project.name}`);
  await signIn(page, writer, '/es/blog/escritorio');
  await page.addInitScript(() => {
    const shifts: number[] = [];
    Object.assign(window, { shifts });
    new PerformanceObserver((list) => list.getEntries().forEach((entry) => shifts.push((entry as PerformanceEntry & { value: number }).value))).observe({ type: 'layout-shift', buffered: true });
  });
  for (const path of readerPages) {
    const answer = answered(page);
    await page.goto(path);
    expect(await (await answer).json()).toEqual({ viewer: 'writer' });
    await expect(wayIn(page, es.Desk.title), path).toHaveAttribute('href', '/es/blog/escritorio');
    await expect(wayIn(page, es.SiteShell.signIn), path).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { shifts: number[] }).shifts.reduce((sum, value) => sum + value, 0)), path).toBeLessThan(0.01);
    // With this person's cookie the HTML is what a stranger gets
    const html = await (await page.request.get(`${baseURL}${path}`)).text();
    expect(html).toContain(`href="/es/blog/entrar"`);
    expect(html).not.toContain(writer);
  }
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expect(wayIn(page, es.Desk.title)).toBeInViewport({ ratio: 1 });
  await wayIn(page, es.Desk.title).click();
  await page.waitForURL('**/es/blog/escritorio');
});

test('for a reader it leads to the account, and after signing out it is the way in again', async ({ page }, info) => {
  const reader = person(info, 'reader');
  grantRole(reader, 'reader');
  await signIn(page, reader, '/es/blog');
  await wayIn(page, es.Account.title).click();
  await page.waitForURL('**/es/blog/cuenta');
  await page.getByRole('button', { name: es.Account.signOut }).click();
  await page.waitForURL((url) => !url.pathname.endsWith('/cuenta'));
  await page.goto('/es/blog');
  await expect(wayIn(page, es.SiteShell.signIn)).toHaveAttribute('href', '/es/blog/entrar');
  await expect(wayIn(page, es.Account.title)).toHaveCount(0);
});

for (const [failure, answer] of [
  ['the network fails', null],
  ['the server fails', { status: 500, body: 'oops' }],
  ['the answer is not what it should be', { status: 200, contentType: 'application/json', body: '{"viewer":"owner"}' }],
  ['the answer is a page', { status: 200, contentType: 'text/html', body: '<p>hello</p>' }],
] as const) {
  test(`when ${failure}, the way in stays`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/api/auth/viewer', (route) => (answer ? route.fulfill(answer) : route.abort()));
    const asked = page.waitForRequest('**/api/auth/viewer');
    await page.goto('/es/blog');
    await asked;
    await expect(wayIn(page, es.SiteShell.signIn)).toHaveAttribute('href', '/es/blog/entrar');
    await wayIn(page, es.SiteShell.signIn).click();
    await page.waitForURL('**/es/blog/entrar');
    expect(errors).toEqual([]);
  });
}
