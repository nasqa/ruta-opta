import es from '../messages/es.json';
import { expect, test } from './support';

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
