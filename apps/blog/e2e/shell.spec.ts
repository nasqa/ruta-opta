import es from '../messages/es.json';
import { catalogs, words } from './every-page';
import { expect, fixtures, test } from './support';

for (const locale of ['es', 'en'] as const) test(`the footer links to the landing by literal paths (${locale})`, async ({ page }) => {
  const { sections, footer: copy } = catalogs[locale].SiteShell;
  await page.goto(`/${locale}/blog`);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const footer = page.getByRole('contentinfo');
  await expect(footer.getByRole('link', { name: sections.about })).toHaveAttribute('href', `/${locale}#about`);
  await expect(footer.getByRole('link', { name: sections.allies })).toHaveAttribute('href', `/${locale}#allies`);
  await expect(footer.getByRole('link', { name: copy.privacy })).toHaveAttribute('href', { es: '/es/privacidad', en: '/en/privacy' }[locale]);
  await expect(footer.getByRole('link', { name: copy.infoEmail })).toHaveAttribute('href', `mailto:${copy.infoEmail}`);
  await expect(footer.getByText(String(new Date().getFullYear()))).toBeVisible();
  await expect(footer).toBeInViewport();
});

// A plain anchor, not next-intl's Link: /es is the landing's page, and the blog's Link would build a blog URL for it. The "Blog" label beside it
// keeps the way to the list. Runs in light and dark: the logo is the same link in both, and only its file changes (next test)
for (const locale of ['es', 'en'] as const) test(`the header logo links to the landing home and the Blog label to the blog list (${locale})`, async ({ page }, info) => {
  await page.goto(`/${locale}/blog`);
  const header = page.getByRole('banner');
  const logo = header.getByRole('link', { name: catalogs[locale].SiteShell.home, exact: true });
  await expect(logo).toHaveAttribute('href', `/${locale}`);
  await expect(logo.locator('span')).toHaveCSS('background-image', /opta-horizontal/);
  await expect(header.getByRole('link', { name: catalogs[locale].Common.blog, exact: true })).toHaveAttribute('href', `/${locale}/blog`);
  // And the languages (a phone has the other one alone), and the way in
  await expect(header.getByRole('link')).toHaveCount(info.project.name.startsWith('phone') ? 4 : 5);
});

// The way in is the same plain link on every reader page (no session read, so the pages stay cached), and it fits the line at 320 px
for (const locale of ['es', 'en'] as const) test(`every reader page has the way in at the end of the header, and it opens the sign-in page (${locale})`, async ({ page }) => {
  const { posts, authors, topics, territories } = fixtures;
  const [t, w, blog] = [catalogs[locale], words[locale], `/${locale}/blog`];
  // A post has one page, in the language it is written in
  for (const path of [blog, ...(locale === 'es' ? [`${blog}/${posts.cover}`] : []), `${blog}/@${authors.lena}`, `${blog}/${w.topic}/${topics.learning}`, `${blog}/${w.territory}/${territories.valle}`]) {
    await page.goto(path);
    const signIn = page.getByRole('banner').getByRole('link', { name: t.SiteShell.signIn, exact: true });
    await expect(signIn, path).toHaveAttribute('href', `${blog}/${w.signIn}`);
    await expect(signIn, path).toBeInViewport();
  }
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('banner').getByRole('link', { name: t.SiteShell.signIn, exact: true }).click();
  await page.waitForURL(`**${blog}/${w.signIn}`);
  await expect(page.getByRole('heading', { level: 1, name: t.SignIn.title })).toBeVisible();
  await expect(page.getByRole('textbox', { name: t.SignIn.fields.email.label })).toBeVisible();
});

test('the horizon closes the page in both schemes, each with its own drawing and never fetching the other', async ({ page }, testInfo) => {
  const files: string[] = [];
  page.on('request', (request) => /footer-horizon/.test(request.url()) && files.push(request.url()));
  await page.goto('/es/blog');
  const dark = testInfo.project.name.endsWith('dark');
  const [day, night] = [page.locator('footer img[src*="footer-horizon."]'), page.locator('footer img[src*="footer-horizon-dark."]')];
  const [drawn, other] = dark ? [night, day] : [day, night];
  await page.getByRole('contentinfo').getByRole('link').last().scrollIntoViewIfNeeded();
  await expect(drawn).toBeVisible();
  await expect(other).toBeHidden();
  await expect.poll(() => drawn.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
  // The footer starts under the content, so no line of the page shows between them at a fractional scale
  expect(await page.locator('footer').evaluate((footer) => (footer.previousElementSibling?.getBoundingClientRect().bottom ?? 0) - footer.getBoundingClientRect().top)).toBeGreaterThan(0.5);
  expect(files.length).toBeGreaterThan(0);
  expect(files.filter((file) => file.includes('footer-horizon-dark') !== dark)).toEqual([]);
});

test('the header logo swaps to the paper wordmark in dark, and a dark page never fetches the other', async ({ page }, testInfo) => {
  const files: string[] = [];
  page.on('response', (response) => response.ok() && /opta-horizontal/.test(response.url()) && files.push(response.url()));
  await page.goto('/es/blog');
  const drawn = testInfo.project.name.endsWith('dark') ? /opta-horizontal-light/ : /opta-horizontal-mono/;
  const logo = page.getByRole('banner').getByRole('link', { name: es.SiteShell.home, exact: true }).locator('span');
  await expect(logo).toHaveCSS('background-image', drawn);
  // The box keeps the drawing's own proportions
  const box = await logo.boundingBox();
  expect((box?.width ?? 0) / (box?.height ?? 1)).toBeCloseTo(698.3 / 258.5, 1);
  await expect.poll(() => files.some((file) => drawn.test(file))).toBe(true);
  // The footer, dark in both schemes, draws the paper one in light too; nothing in a dark page draws the mono
  if (testInfo.project.name.endsWith('dark')) expect(files.filter((file) => !drawn.test(file))).toEqual([]);
});

test('the secondary buttons keep their contrast in both schemes: the action link is outlined, not Mantine default', async ({ page }) => {
  await page.goto('/es/blog/@lena-brook');
  const back = page.getByRole('link', { name: es.Author.all });
  await expect(back).toBeVisible();
  expect(await back.evaluate((element) => getComputedStyle(element).borderTopWidth)).not.toBe('0px');
});

test('the header has an edge only while the page passes under it', async ({ page }) => {
  await page.goto('/es/blog');
  const opacity = () =>
    page.getByRole('banner').evaluate((element) => {
      const pixel = document.createElement('canvas').getContext('2d');
      if (!pixel) return null;
      pixel.fillStyle = getComputedStyle(element).borderBottomColor;
      pixel.fillRect(0, 0, 1, 1);

      return pixel.getImageData(0, 0, 1, 1).data[3];
    });
  expect(await opacity()).toBe(0);
  await page.evaluate(() => window.scrollTo(0, 200));
  await expect.poll(opacity).toBe(255);
});

test('the band that ends a post is against the footer, on a screen taller than the post too', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 2400 });
  await page.goto('/es/blog/field-note-07');
  const bandEnd = await page.locator('[data-band]').evaluate((element) => element.getBoundingClientRect().bottom + window.scrollY);
  expect(bandEnd).toBeCloseTo(2400, 0);
});
