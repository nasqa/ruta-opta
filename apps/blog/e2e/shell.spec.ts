import es from '../messages/es.json';
import { expect, fixtures, test } from './support';

test('the footer links to the landing by literal paths', async ({ page }) => {
  await page.goto('/es/blog');
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const footer = page.getByRole('contentinfo');
  await expect(footer.getByRole('link', { name: es.SiteShell.sections.about })).toHaveAttribute('href', '/es#about');
  await expect(footer.getByRole('link', { name: es.SiteShell.sections.allies })).toHaveAttribute('href', '/es#allies');
  await expect(footer.getByRole('link', { name: es.SiteShell.footer.privacy })).toHaveAttribute('href', '/es/privacidad');
  await expect(footer.getByRole('link', { name: es.SiteShell.footer.infoEmail })).toHaveAttribute('href', `mailto:${es.SiteShell.footer.infoEmail}`);
  await expect(footer.getByText(String(new Date().getFullYear()))).toBeVisible();
  await expect(footer).toBeInViewport();
});

// A plain anchor, not next-intl's Link: /es is the landing's page, and the blog's Link would build a blog URL for it. The "Blog" label beside it
// keeps the way to the list. Runs in light and dark: the logo is the same link in both, and only its file changes (next test)
test('the header logo links to the landing home and the Blog label to the blog list', async ({ page }) => {
  await page.goto('/es/blog');
  const header = page.getByRole('banner');
  const logo = header.getByRole('link', { name: es.SiteShell.home, exact: true });
  await expect(logo).toHaveAttribute('href', '/es');
  await expect(logo.locator('picture img')).toBeVisible();
  await expect(header.getByRole('link', { name: es.Common.blog, exact: true })).toHaveAttribute('href', '/es/blog');
  await expect(header.getByRole('link')).toHaveCount(3);
});

// The way in is the same plain link on every reader page (no session read, so the pages stay cached), and it fits the line at 320 px
test('every reader page has the way in at the end of the header, and it opens the sign-in sheet', async ({ page }) => {
  const { posts, authors, topics, territories } = fixtures;
  for (const path of ['/es/blog', `/es/blog/${posts.cover}`, `/es/blog/@${authors.lena}`, `/es/blog/tema/${topics.learning}`, `/es/blog/territorio/${territories.valle}`]) {
    await page.goto(path);
    const signIn = page.getByRole('banner').getByRole('link', { name: es.SiteShell.signIn, exact: true });
    await expect(signIn, path).toHaveAttribute('href', '/es/blog/entrar');
    await expect(signIn, path).toBeInViewport();
  }
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('banner').getByRole('link', { name: es.SiteShell.signIn, exact: true }).click();
  await page.waitForURL('**/es/blog/entrar');
  await expect(page.getByRole('heading', { level: 1, name: es.SignIn.title })).toBeVisible();
  await expect(page.getByRole('textbox', { name: es.SignIn.fields.email.label })).toBeVisible();
});

test('the paper horizon is shown in light and hidden in dark, where it would be a pale band', async ({ page }, testInfo) => {
  await page.goto('/es/blog');
  const horizon = page.locator('footer img').first();
  await (testInfo.project.name.endsWith('dark') ? expect(page.locator('footer > div').first()).toBeHidden() : expect(horizon).toBeVisible());
});

test('the header logo swaps to the paper wordmark in dark', async ({ page }, testInfo) => {
  await page.goto('/es/blog');
  const logo = page.locator('header picture img');
  const dark = testInfo.project.name.endsWith('dark');
  await expect.poll(() => logo.evaluate((element: HTMLImageElement) => element.currentSrc.includes('opta-horizontal-light'))).toBe(dark);
});

test('the secondary buttons keep their contrast in both schemes: the action link is outlined, not Mantine default', async ({ page }) => {
  await page.goto('/es/blog/stories-from-the-river');
  const back = page.getByRole('link', { name: es.Post.all });
  await expect(back).toBeVisible();
  expect(await back.evaluate((element) => getComputedStyle(element).borderTopWidth)).not.toBe('0px');
});
