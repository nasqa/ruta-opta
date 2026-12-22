import { expect, type Page, test } from '@playwright/test';
import en from '../messages/en.json';
import es from '../messages/es.json';
import { events } from '../src/modules/analytics/catalog';
import { contrastRatio, type Rgb } from './contrast';
import { goalOfElement } from './fixtures';

const messages = { es, en };
const locales = ['es', 'en'] as const;
const ogLocales = { es: 'es_CO', en: 'en_US' };
// The site URL the server was built with (next.config.ts bakes it from URL when the build is not a Netlify preview); the run itself serves on its own port
const site = new URL(process.env.URL ?? 'http://localhost:3000');
const meta = (page: Page, selector: string) => page.locator(selector).getAttribute('content');
// The sections the header and the footer link to, in page order
const sections = ['about', 'how', 'tourism', 'infancia', 'allies'] as const;
const routes = ['fund', 'join', 'partner'] as const;
const privacyPaths = { es: '/es/privacidad', en: '/en/privacy' };
// The media switch the build was made with (NEXT_PUBLIC_MEDIA_BASE_URL is inlined at build time). The run must use the same value,
// or the first structural check below fails: CI builds and tests with it unset, the media-on run uses /media-dev (docs/media.md)
const mediaBase = process.env.NEXT_PUBLIC_MEDIA_BASE_URL ?? '';
const mediaOn = mediaBase !== '';
const fromMediaHost = (id: string) => new RegExp(`^${mediaBase.replaceAll('.', '\\.')}/p/${id}\\.`);
const isMedia = (url: URL) => mediaOn && url.href.startsWith(new URL(`${mediaBase}/`, url.origin).href);

for (const locale of locales) {
  const { Prelaunch, SiteShell } = messages[locale];

  test.describe(`/${locale} home`, () => {
    test('the hero art band is 16:9 and carries exactly one sun', async ({ page }) => {
      await page.goto(`/${locale}`);
      const hero = page.locator('section[aria-labelledby="hero-title"]');
      const sun = hero.locator('img[src*="sun"]');

      await expect(sun).toHaveCount(1);
      const box = await sun.locator('xpath=..').boundingBox();
      if (!box) throw new Error('the hero art band has no box');
      expect(Math.abs(box.width / box.height - 16 / 9)).toBeLessThan(0.02);
    });

    test('has one h1 and the sections in order', async ({ page }) => {
      await page.goto(`/${locale}`);

      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(Prelaunch.title);
      // The footer's column titles are h2 too, outside main
      await expect(page.getByRole('main').getByRole('heading', { level: 2 })).toHaveText([
        Prelaunch.thesis.title,
        Prelaunch.places.title,
        Prelaunch.methodTitle,
        Prelaunch.tourism.title,
        Prelaunch.infancia.title,
        Prelaunch.allies.title,
        Prelaunch.who.title,
        Prelaunch.listTitle,
      ]);
    });

    test('every section the header and the footer link to is on the page, in order', async ({ page }) => {
      await page.goto(`/${locale}`);

      expect(await page.locator('main > section[id]').evaluateAll((elements) => elements.map(({ id }) => id))).toEqual([...sections, 'lista']);
    });

    test('the sticky header links to the sections from 66em, lands them below itself, and takes the links off the header on phones', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(`/${locale}`);
      const header = page.getByRole('banner');
      const nav = header.getByRole('navigation', { name: SiteShell.sections.label, exact: true });

      await expect(nav.getByRole('link')).toHaveText(sections.map((section) => SiteShell.sections[section]));
      for (const section of sections) await expect(nav.getByRole('link', { name: SiteShell.sections[section], exact: true })).toHaveAttribute('href', `#${section}`);
      // Targets of at least 44 px (WCAG 2.5.5, well over 2.5.8's 24)
      for (const height of await nav.getByRole('link').evaluateAll((links) => links.map((link) => link.getBoundingClientRect().height))) expect(height).toBeGreaterThanOrEqual(44);

      // The blog is another page, not a section: a plain link beside the nav that says "on this page", with its own event and a full target
      const blog = header.getByRole('link', { name: SiteShell.sections.blog, exact: true });
      await expect(nav.getByRole('link', { name: SiteShell.sections.blog })).toHaveCount(0);
      await expect(blog).toHaveAttribute('href', '/es/blog');
      await expect(blog).toHaveAttribute('hreflang', 'es');
      expect(await goalOfElement(blog)).toBe(events['header-blog'].goal);
      expect((await blog.boundingBox())?.height).toBeGreaterThanOrEqual(44);

      await nav.getByRole('link', { name: SiteShell.sections.allies, exact: true }).click();
      await expect(page).toHaveURL(/#allies$/);
      const bar = await header.boundingBox();
      const title = await page.locator('#allies-title').boundingBox();
      if (!bar || !title) throw new Error('no header or allies title box');
      expect(bar.y, 'the header stays at the top').toBe(0);
      expect(title.y, 'the title lands below the header').toBeGreaterThanOrEqual(bar.y + bar.height);

      await page.setViewportSize({ width: 375, height: 667 });
      await expect(header.locator(`nav[aria-label="${SiteShell.sections.label}"]`)).toBeHidden();
    });

    // The links, the blog's included, are the widest thing on the line (about 1022 px in Spanish): a misfit shows as a sideways scroll
    test('the header holds its one line from 66em, where the links take over, and the menu takes over a pixel below', async ({ page }) => {
      const header = page.getByRole('banner');
      const nav = header.getByRole('navigation', { name: SiteShell.sections.label, exact: true });
      const button = header.getByRole('button', { name: SiteShell.menu, exact: true });
      const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

      await page.setViewportSize({ width: 1056, height: 800 });
      await page.goto(`/${locale}`);
      await page.evaluate(() => document.fonts.ready);
      await expect(nav).toBeVisible();
      await expect(button).toBeHidden();
      expect(await fits()).toBe(true);

      await page.setViewportSize({ width: 1055, height: 800 });
      await expect(nav).toBeHidden();
      await expect(button).toBeVisible();
      expect(await fits()).toBe(true);
    });

    test('on a phone the section links wait behind the menu button, and the panel closes on a link, on Escape and on a tap outside', async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 667 });
      await page.goto(`/${locale}`);
      const header = page.getByRole('banner');
      const button = header.getByRole('button', { name: SiteShell.menu, exact: true });
      const panel = header.getByRole('navigation', { name: SiteShell.menu, exact: true });

      await expect(button).toHaveAttribute('aria-expanded', 'false');
      await expect(panel).toBeHidden();
      expect((await button.boundingBox())?.height).toBeGreaterThanOrEqual(44);

      await button.click();
      await expect(button).toHaveAttribute('aria-expanded', 'true');
      // The blog's link comes last: the same plain link, with the menu's own event
      await expect(panel.getByRole('link')).toHaveText([...sections.map((section) => SiteShell.sections[section]), SiteShell.sections.blog]);
      const blog = panel.getByRole('link', { name: SiteShell.sections.blog, exact: true });
      await expect(blog).toHaveAttribute('href', '/es/blog');
      await expect(blog).toHaveAttribute('hreflang', 'es');
      expect(await goalOfElement(blog)).toBe(events['menu-blog'].goal);
      expect((await blog.boundingBox())?.height).toBeGreaterThanOrEqual(44);

      await panel.getByRole('link', { name: SiteShell.sections.tourism, exact: true }).click();
      await expect(panel).toBeHidden();
      await expect(page).toHaveURL(/#tourism$/);

      await button.click();
      await page.keyboard.press('Escape');
      await expect(panel).toBeHidden();
      await expect(button).toBeFocused();

      await button.click();
      await page.mouse.click(8, 400);
      await expect(panel).toBeHidden();

      // The header stays on one line even at the narrowest phones: a misfit would show as a sideways scroll
      await page.setViewportSize({ width: 320, height: 568 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });

    test('the method is three steps in an ordered list, each with its piece', async ({ page }) => {
      await page.goto(`/${locale}`);
      const steps = page.locator('section[aria-labelledby="method-title"] ol > li');

      await expect(steps).toHaveCount(3);
      await expect(steps.getByRole('heading', { level: 3 })).toHaveText([Prelaunch.stages.grow.name, Prelaunch.stages.create.name, Prelaunch.stages.connect.name]);
      await expect(steps.locator('img')).toHaveCount(3);
    });

    test('on a phone each piece of the method sits in the middle of its step', async ({ page }, { project }) => {
      test.skip(!project.name.startsWith('phone'), 'a one-column layout');
      await page.goto(`/${locale}`);

      for (const step of await page.locator('section[aria-labelledby="method-title"] ol > li').all()) {
        const [step_, piece] = await Promise.all([step.boundingBox(), step.locator('img').boundingBox()]);
        if (!step_ || !piece) throw new Error('a step or its piece has no box');
        expect(Math.abs(piece.x + piece.width / 2 - (step_.x + step_.width / 2))).toBeLessThanOrEqual(1);
        expect(piece.width).toBeLessThan(step_.width);
      }
    });

    test('names the six prioritized territories in order, each with its piece and nothing else', async ({ page }) => {
      await page.goto(`/${locale}`);
      const territories = page.getByRole('group', { name: Prelaunch.thesis.territoriesLabel, exact: true });

      await expect(territories.getByRole('heading', { level: 3 })).toHaveText(['Quindío', 'Risaralda', 'Nariño', 'Caldas', 'Valle del Cauca', 'Chocó']);
      await expect(territories.locator('img')).toHaveCount(6);
      // No description and no status: the name and its piece
      await expect(territories.getByRole('listitem')).toHaveCount(6);
      for (const item of await territories.getByRole('listitem').all()) await expect(item.locator('p')).toHaveCount(0);
    });

    test('the origin comes with its author, and the four ways of working are a list of their own', async ({ page }) => {
      await page.goto(`/${locale}`);
      const thesis = page.locator('section[aria-labelledby="thesis-title"]');

      await expect(thesis.getByText(Prelaunch.thesis.text, { exact: true })).toBeVisible();
      await expect(thesis.getByText(Prelaunch.thesis.text2, { exact: true })).toBeVisible();
      await expect(thesis.locator('figure p')).toHaveText(Prelaunch.thesis.stance);
      await expect(thesis.locator('figure figcaption')).toHaveText(Prelaunch.thesis.stanceAuthor);
      const approach = thesis.getByRole('list', { name: Prelaunch.thesis.approachLabel, exact: true });
      await expect(approach.getByRole('listitem')).toHaveCount(4);
      await expect(approach.getByRole('heading', { level: 3 })).toHaveText(
        (['listen', 'recognize', 'connect', 'decide'] as const).map((key) => Prelaunch.thesis.approach[key].title),
      );
    });

    test('only the hero art is fetched first; every other piece is lazy and sized before it loads, and only the photos are described', async ({ page }) => {
      await page.goto(`/${locale}`);
      const hero = page.locator('section[aria-labelledby="hero-title"] img:not([src*="sun"])');

      await expect(hero).toHaveAttribute('fetchpriority', 'high');
      await expect(hero).not.toHaveAttribute('loading', 'lazy');
      const images = await page.locator('main img, footer img').evaluateAll((elements) =>
        elements
          .filter((image) => !image.closest('section[aria-labelledby="hero-title"]'))
          .map((image) => ({ src: image.getAttribute('src') ?? '', loading: image.getAttribute('loading'), alt: image.getAttribute('alt'), width: image.getAttribute('width'), height: image.getAttribute('height') })),
      );
      const photos = images.filter(({ src }) => isMedia(new URL(src, page.url())));
      const art = images.filter((image) => !photos.includes(image));
      const sized = { loading: 'lazy', width: expect.stringMatching(/^\d+$/), height: expect.stringMatching(/^\d+$/) };
      // Six territories, three steps and Turismo Vivo (a photo takes its place when the media are on); the footer's horizon and mark
      expect(art).toHaveLength(mediaOn ? 11 : 12);
      for (const image of art) expect(image).toMatchObject({ ...sized, alt: '' });
      // Method, Turismo Vivo and Infancia, each described in the messages
      expect(photos.map(({ alt }) => alt)).toEqual(mediaOn ? [Prelaunch.media.method, Prelaunch.media.tourism, Prelaunch.media.infancia] : []);
      for (const photo of photos) expect(photo).toMatchObject(sized);
    });

    test('the hero buttons jump to the sign-up form and to the allies', async ({ page }) => {
      await page.goto(`/${locale}`);

      await expect(page.getByRole('link', { name: Prelaunch.cta, exact: true })).toHaveAttribute('href', '#lista');
      await expect(page.getByRole('link', { name: Prelaunch.ctaAllies, exact: true })).toHaveAttribute('href', '#allies');
      await expect(page.getByRole('link', { name: Prelaunch.tourismLink, exact: true })).toHaveAttribute('href', '#lista');
      await expect(page.locator('#lista')).toHaveCount(1);
      await expect(page.locator('#allies')).toHaveCount(1);
    });

    // Each way of connecting has its own title, and the message it opens is already written for it: the lead arrives qualified
    test('each ally route opens a WhatsApp message and an email subject written for it, and collects nothing', async ({ page }) => {
      await page.goto(`/${locale}`);
      const allies = page.locator('section[aria-labelledby="allies-title"]');
      const list = allies.getByRole('list', { name: Prelaunch.allies.title, exact: true });

      await expect(allies.getByText(Prelaunch.allies.text, { exact: true })).toBeVisible();
      await expect(list.getByRole('listitem')).toHaveCount(routes.length);
      await expect(list.getByRole('heading', { level: 3 })).toHaveText(routes.map((route) => Prelaunch.allies.routes[route].label));
      for (const route of routes) {
        const copy = Prelaunch.allies.routes[route];
        const card = list.getByRole('listitem').filter({ has: page.getByRole('heading', { level: 3, name: copy.label, exact: true }) });
        const whatsapp = card.getByRole('link', { name: new RegExp(`^${copy.cta}`) });
        const email = card.getByRole('link', { name: `${Prelaunch.allies.byEmail}: ${copy.label}`, exact: true });

        await expect(card.getByText(copy.offer, { exact: true })).toBeVisible();
        await expect(whatsapp).toHaveText(copy.cta);
        await expect(whatsapp).toHaveAttribute('href', `https://wa.me/${Prelaunch.allies.whatsapp.number}?text=${encodeURIComponent(copy.message)}`);
        await expect(whatsapp).toHaveAttribute('target', '_blank');
        await expect(whatsapp).toHaveAttribute('rel', /noopener/);
        // The new tab is announced, and the visible label stays inside the accessible name (WCAG 2.5.3)
        await expect(whatsapp).toHaveAttribute('aria-label', Prelaunch.allies.whatsapp.opensNewTab.replace('{label}', copy.cta));
        await expect(email).toHaveAttribute('href', `mailto:${Prelaunch.allies.email.address}?subject=${encodeURIComponent(copy.subject)}`);
      }
      // Three buttons and nothing else to fill in or copy: no "different case" block, no copy control
      await expect(allies.locator('input, textarea, select, form, button')).toHaveCount(0);
    });

    // Under the tourism panel and before the allies; a plain editorial band, with a call to action for adults only
    test('the childhood section follows tourism, shows a photo only from the media host, and its call to action opens a written WhatsApp message and email', async ({ page }) => {
      await page.goto(`/${locale}`);
      const infancia = page.locator('section#infancia');

      await expect(infancia).toHaveAttribute('aria-labelledby', 'infancia-title');
      await expect(infancia.getByRole('heading', { level: 2, name: Prelaunch.infancia.title, exact: true })).toBeVisible();
      await expect(infancia.getByText(Prelaunch.infancia.text, { exact: true })).toBeVisible();
      await expect(infancia.getByText(Prelaunch.infancia.audience, { exact: true })).toBeVisible();
      const order = await page.locator('main > section[id]').evaluateAll((elements) => elements.map(({ id }) => id));
      expect(order.indexOf('infancia')).toBe(order.indexOf('tourism') + 1);
      // A child's photograph is personal data and the repository is public: one photo, served from the media host only when the media
      // are on (docs/decisions/0006-photos-of-people.md), described in the messages; nothing else
      await expect(infancia.locator('svg, video')).toHaveCount(0);
      if (mediaOn) {
        await expect(infancia.locator('img')).toHaveCount(1);
        await expect(infancia.locator('img')).toHaveAttribute('src', fromMediaHost('infancia'));
        await expect(infancia.locator('img')).toHaveAttribute('alt', Prelaunch.media.infancia);
      } else await expect(infancia.locator('img, picture')).toHaveCount(0);

      const whatsapp = infancia.getByRole('link', { name: new RegExp(`^${Prelaunch.infancia.cta}`) });
      const email = infancia.getByRole('link', { name: `${Prelaunch.allies.byEmail}: ${Prelaunch.infancia.title}`, exact: true });
      await expect(whatsapp).toHaveText(Prelaunch.infancia.cta);
      await expect(whatsapp).toHaveAttribute('href', `https://wa.me/${Prelaunch.allies.whatsapp.number}?text=${encodeURIComponent(Prelaunch.infancia.message)}`);
      await expect(whatsapp).toHaveAttribute('target', '_blank');
      await expect(whatsapp).toHaveAttribute('rel', /noopener/);
      await expect(whatsapp).toHaveAttribute('aria-label', Prelaunch.allies.whatsapp.opensNewTab.replace('{label}', Prelaunch.infancia.cta));
      await expect(email).toHaveText(Prelaunch.allies.byEmail);
      await expect(email).toHaveAttribute('href', `mailto:${Prelaunch.allies.email.address}?subject=${encodeURIComponent(Prelaunch.infancia.subject)}`);
      await expect(infancia.locator('input, textarea, select, form, button')).toHaveCount(0);
    });

    test('the sign-up consent starts unchecked, and the notice under it links the localized policy', async ({ page }) => {
      await page.goto(`/${locale}`, { waitUntil: 'networkidle' });
      const form = page.locator('#lista');
      const { label, notice } = messages[locale].Waitlist.consent;
      const checkbox = form.getByRole('checkbox', { name: label, exact: true });

      await expect(checkbox).not.toBeChecked();
      // The notice is the box's description, outside its label
      await expect(checkbox).toHaveAccessibleDescription(notice.replace(/<\/?privacy>/g, '').replace(/\s+/g, ' '));
      const policyLink = /<privacy>(.+)<\/privacy>/.exec(notice)?.[1] ?? 'no <privacy> link in the notice';
      await expect(form.getByRole('link', { name: policyLink, exact: true })).toHaveAttribute('href', privacyPaths[locale]);
    });

    // Who answers: its own section after the allies (Santiago, 2026-11-24), and again in the footer
    test('names the foundation in its own section and in the footer', async ({ page }) => {
      await page.goto(`/${locale}`, { waitUntil: 'networkidle' });
      const who = page.locator('section[aria-labelledby="who-title"]');
      await expect(who.getByRole('heading', { level: 2, name: Prelaunch.who.title, exact: true })).toBeVisible();
      await expect(who).toContainText(Prelaunch.who.legalName);
      await expect(who.getByRole('link', { name: Prelaunch.privacyLink, exact: true })).toHaveAttribute('href', privacyPaths[locale]);
      const order = await page.locator('main > section').evaluateAll((sections) => sections.map((section) => section.id || section.getAttribute('aria-labelledby')));
      expect(order.indexOf('who-title')).toBe(order.indexOf('allies') + 1);
      await expect(page.getByRole('contentinfo')).toContainText(Prelaunch.who.legalName);
    });

    test('has its own title, canonical and social card', async ({ page, request }) => {
      await page.goto(`/${locale}`);

      await expect(page).toHaveTitle(Prelaunch.metaTitle);
      await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', Prelaunch.metaDescription);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `${site.origin}/${locale}`);
      expect(await meta(page, 'meta[property="og:site_name"]')).toBe(messages[locale].Site.name);
      expect(await meta(page, 'meta[property="og:title"]')).toBe(Prelaunch.ogTitle);
      expect(await meta(page, 'meta[property="og:description"]')).toBe(Prelaunch.ogDescription);
      expect(await meta(page, 'meta[name="twitter:title"]')).toBe(Prelaunch.ogTitle);
      expect(await meta(page, 'meta[name="twitter:description"]')).toBe(Prelaunch.ogDescription);
      expect(await meta(page, 'meta[property="og:locale"]')).toBe(ogLocales[locale]);
      expect(await meta(page, 'meta[property="og:locale:alternate"]')).toBe(ogLocales[locale === 'es' ? 'en' : 'es']);
      expect(await meta(page, 'meta[property="og:image:alt"]')).toBe(Prelaunch.ogAlt);
      expect(await meta(page, 'meta[name="twitter:card"]')).toBe('summary_large_image');
      const image = await meta(page, 'meta[property="og:image"]');
      // A stable, versioned file per locale, never a hashed asset, with the size and type a first share needs
      expect(image).toMatch(new RegExp(`^${site.origin}/og/home-${locale}-v\\d+\\.jpg$`));
      expect(await meta(page, 'meta[name="twitter:image"]')).toBe(image);
      expect(await meta(page, 'meta[property="og:image:width"]')).toBe('1200');
      expect(await meta(page, 'meta[property="og:image:height"]')).toBe('630');
      expect(await meta(page, 'meta[property="og:image:type"]')).toBe('image/jpeg');
      // The absolute URL points at the baked-in site URL, not this run's port: ask this run's server for the same path
      const response = await request.get(new URL(image ?? '').pathname);
      expect(response.status()).toBe(200);
      expect(response.headers()['content-type']).toContain('image/jpeg');
    });

    test('every hreflang alternate answers 200', async ({ page, request }) => {
      await page.goto(`/${locale}`);
      const hrefs = await page.locator('link[rel="alternate"][hreflang]').evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''));

      expect(hrefs).toHaveLength(3);
      for (const href of hrefs) {
        const { pathname } = new URL(href);
        // x-default is the Spanish page itself, so every alternate is a page, never a redirect
        expect((await request.get(pathname, { maxRedirects: 0 })).status(), href).toBe(200);
      }
    });

    test('the structured data parses and names the organization once', async ({ page, request }) => {
      await page.goto(`/${locale}`);
      const scripts = page.locator('script[type="application/ld+json"]');

      await expect(scripts).toHaveCount(1);
      const data = JSON.parse((await scripts.textContent()) ?? '');
      const organization = data['@graph'].find((node: { '@type': string }) => node['@type'] === 'Organization');
      const website = data['@graph'].find((node: { '@type': string }) => node['@type'] === 'WebSite');
      expect(data['@context']).toBe('https://schema.org');
      expect(organization.name).toBe('Ruta Opta');
      // Ruta Opta is the foundation's initiative: the legal name is the parent's
      expect(organization.legalName).toBeUndefined();
      expect(organization.parentOrganization).toMatchObject({ '@type': 'Organization', name: Prelaunch.who.legalName });
      // Both point at the site root in every language: one Organization, and a WebSite @id per language
      expect(organization.url).toBe(`${site.origin}/`);
      expect(website.url).toBe(`${site.origin}/`);
      expect(organization['@id']).toBe(`${site.origin}/#organization`);
      expect(website['@id']).toBe(`${site.origin}/${locale}#website`);
      expect(website.alternateName).toEqual(['rutaopta.org']);
      expect(website.inLanguage).toBe(locale);
      // The footer's Instagram account is personal: no profile is declared as the organization's
      expect(organization).not.toHaveProperty('sameAs');
      expect(organization.contactPoint).toMatchObject({ email: Prelaunch.allies.email.address, telephone: `+${Prelaunch.allies.whatsapp.number}` });
      expect((await request.get(new URL(organization.logo).pathname)).status()).toBe(200);
    });
  });
}

test('contrastRatio follows WCAG: black on white is 21, equal colours are 1', () => {
  expect(contrastRatio([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 5);
  expect(contrastRatio([255, 255, 255], [0, 0, 0])).toBeCloseTo(21, 5);
  expect(contrastRatio([118, 118, 118], [118, 118, 118])).toBe(1);
  expect(contrastRatio([118, 118, 118], [255, 255, 255])).toBeCloseTo(4.54, 2);
});

// The colour a CSS colour resolves to in sRGB, whatever space the theme wrote it in
const textColor = (page: Page, selector: string) =>
  page.locator(selector).evaluate((element): Rgb => {
    const context = document.createElement('canvas').getContext('2d');
    if (!context) throw new Error('no canvas');
    context.fillStyle = getComputedStyle(element).color;
    context.fillRect(0, 0, 1, 1);
    const [red = 0, green = 0, blue = 0] = context.getImageData(0, 0, 1, 1).data;
    return [red, green, blue];
  });

// Every distinct colour painted in the element's box once its text is hidden: the real pixels the text sits on
const backdrop = async (page: Page, selector: string): Promise<Rgb[]> => {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(`${selector} has no box`);
  const base64 = (await page.screenshot({ clip: box })).toString('base64');
  const packed = await page.evaluate(async (data) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const context = new OffscreenCanvas(image.width, image.height).getContext('2d');
    if (!context) throw new Error('no canvas');
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, image.width, image.height).data;
    const seen = new Set<number>();
    for (let index = 0; index < pixels.length; index += 4) seen.add(((pixels[index] ?? 0) << 16) | ((pixels[index + 1] ?? 0) << 8) | (pixels[index + 2] ?? 0));
    return [...seen];
  }, base64);
  return packed.map((value): Rgb => [(value >> 16) & 255, (value >> 8) & 255, value & 255]);
};

const widths = [375, 768, 1440];

for (const locale of locales) {
  test.describe(`/${locale} text contrast on the real pixels`, () => {
    for (const width of widths) {
      test(`the headline and the lead keep 7:1 at ${width} px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`/${locale}`);
        await page.evaluate(() => document.fonts.ready);

        const targets = ['#hero-title', '#hero-title + p'];
        const colors = await Promise.all(targets.map((selector) => textColor(page, selector)));
        await page.addStyleTag({ content: '#hero-title, #hero-title + p { color: transparent !important; }' });
        for (const [index, selector] of targets.entries()) {
          const text = colors[index];
          if (!text) throw new Error(`no colour for ${selector}`);
          const worst = Math.min(...(await backdrop(page, selector)).map((pixel) => contrastRatio(text, pixel)));
          expect(worst, `${selector} worst pixel contrast`).toBeGreaterThanOrEqual(7);
        }
      });

      // Text beside the art (Turismo Vivo: its two paragraphs come after the overline, the first p of the column), under it (a territory's name) and on the footer's dark band, whose tokens re-resolve there
      test(`the text beside and under the art, and on the dark footer, keeps 7:1 at ${width} px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`/${locale}`, { waitUntil: 'networkidle' });
        await page.evaluate(() => document.fonts.ready);

        const groups = [
          ['#tourism-title ~ p.t-body-lg:nth-of-type(2)', '#tourism-title ~ p.t-body-lg:nth-of-type(3)', '#how li:first-child h3', '#how li:last-child h3'],
          ['footer p.t-body-lg', 'footer nav li:first-child a'],
        ];
        for (const [index, targets] of groups.entries()) {
          // The footer waits under the curtain until the end of the scroll
          if (index === 1) await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
          for (const selector of targets) {
            await page.locator(selector).scrollIntoViewIfNeeded();
            const text = await textColor(page, selector);
            await page.addStyleTag({ content: `${selector} { color: transparent !important; }` });
            const worst = Math.min(...(await backdrop(page, selector)).map((pixel) => contrastRatio(text, pixel)));
            expect(worst, `${selector} worst pixel contrast`).toBeGreaterThanOrEqual(7);
          }
        }
      });
    }
  });
}

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  for (const locale of locales) {
    test(`/${locale} renders the whole page and the hero button reaches the form`, async ({ page }) => {
      await page.goto(`/${locale}`, { waitUntil: 'networkidle' });

      // The context really runs no scripts: Next's client runtime never started
      expect(await page.evaluate(() => Reflect.get(window, 'next'))).toBeUndefined();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(messages[locale].Prelaunch.title);
      await expect(page.locator('section[aria-labelledby="method-title"] ol > li')).toHaveCount(3);
      await page.getByRole('link', { name: messages[locale].Prelaunch.cta, exact: true }).click();
      await expect(page).toHaveURL(/#lista$/);
      await expect(page.locator('#lista')).toBeInViewport();
    });
  }
});

// The photos live on a media host (docs/media.md) and are switched on at build time. Off, the home is exactly what it was; on, each
// photo sits in its own place and nothing else changes
for (const locale of locales) {
  const { Prelaunch } = messages[locale];

  test.describe(`/${locale} media (${mediaOn ? 'on' : 'off'})`, () => {
    if (!mediaOn) {
      test('with the media off: no photo, the tourism illustration, and nothing asked of a media host', async ({ page }) => {
        const asked: string[] = [];
        page.on('request', (request) => (/\/media-dev\/|media\.rutaopta\.org/.test(request.url()) ? asked.push(request.url()) : undefined));
        await page.goto(`/${locale}`, { waitUntil: 'networkidle' });
        await scrollThrough(page);
        await page.waitForLoadState('networkidle');

        await expect(page.locator('main video, main picture')).toHaveCount(0);
        await expect(page.locator('#tourism img[src*="home-tourism"]')).toHaveCount(1);
        expect(asked).toEqual([]);
      });
      return;
    }

    test('each photo sits in its place and is described: Metodología has none, and nothing moves', async ({ page }) => {
      await page.goto(`/${locale}`);
      const photo = (section: string, id: string) => page.locator(`section#${section} picture img[src*="/p/${id}."]`);

      await expect(page.locator('video')).toHaveCount(0);
      await expect(photo('about', 'method')).toHaveAttribute('alt', Prelaunch.media.method);
      await expect(photo('tourism', 'tourism')).toHaveAttribute('alt', Prelaunch.media.tourism);
      await expect(photo('infancia', 'infancia')).toHaveAttribute('alt', Prelaunch.media.infancia);
      await expect(page.locator('section#how picture')).toHaveCount(0);
      await expect(page.locator('section[aria-labelledby="hero-title"] picture')).toHaveCount(0);
    });

    // From 62em the text of both bands relates to its photo, not to the top of a title: the foot of "Por qué existe" and the childhood band
    test('on a wide screen the text sits beside its photo, on the same row', async ({ page }, { project }) => {
      test.skip(!project.name.startsWith('desktop'), 'a wide-screen layout');
      await page.goto(`/${locale}`);
      const box = async (selector: string) => {
        const found = await page.locator(selector).first().boundingBox();
        if (!found) throw new Error(`${selector} has no box`);
        return found;
      };

      const [aboutPhoto, approach, text] = await Promise.all([box('section#about figure:has(picture)'), box('#thesis-approach'), box('#thesis-title + div')]);
      expect(Math.abs(approach.x - text.x), 'the ways of working line up with the text above them').toBeLessThanOrEqual(1);
      expect(Math.abs(aboutPhoto.y - approach.y), 'the ways of working start where the photo starts').toBeLessThanOrEqual(1);
      expect(approach.x).toBeGreaterThan(aboutPhoto.x + aboutPhoto.width);

      const [title, body, picture] = await Promise.all([box('#infancia-title'), box('#infancia-title + div'), box('section#infancia figure')]);
      expect(body.y, 'the text is below the title, not beside it').toBeGreaterThanOrEqual(title.y + title.height);
      expect(body.x).toBeGreaterThan(picture.x + picture.width);
      const gap = Math.abs(body.y + body.height / 2 - (picture.y + picture.height / 2));
      expect(gap, 'the text is centred on the photo').toBeLessThanOrEqual(2);
    });
  });
}

type LayoutShift = PerformanceEntry & { value: number; hadRecentInput: boolean };

const watchLayoutShift = (page: Page) =>
  page.addInitScript(() => {
    Object.assign(window, { shift: 0 });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as LayoutShift[]) if (!entry.hadRecentInput) Object.assign(window, { shift: Number(Reflect.get(window, 'shift')) + entry.value });
    }).observe({ type: 'layout-shift', buffered: true });
  });

const layoutShift = (page: Page) => page.evaluate(() => Number(Reflect.get(window, 'shift')));

// Down the page half a window at a time, so every lazy piece is requested, then back to the top
const scrollThrough = (page: Page) =>
  page.evaluate(async () => {
    for (let y = 0; y < document.documentElement.scrollHeight; y += window.innerHeight / 2) {
      window.scrollTo(0, y);
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    window.scrollTo(0, 0);
  });

for (const locale of locales) {
  test.describe(`/${locale} with the hero image blocked`, () => {
    test('the text stays readable and nothing moves when the image never arrives', async ({ page }) => {
      await watchLayoutShift(page);
      await page.route(/\/_next\/(image|static\/media\/home-hero)/, (route) => route.abort());
      await page.goto(`/${locale}`, { waitUntil: 'domcontentloaded' });
      const before = await page.evaluate(() => document.documentElement.scrollHeight);
      await page.waitForLoadState('networkidle');
      await page.evaluate(() => document.fonts.ready);

      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const art = page.locator('section[aria-labelledby="hero-title"] img:not([src*="sun"])');
      expect(await art.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth), 'the hero image really failed').toBe(0);
      const placeholder = await page.locator('section[aria-labelledby="hero-title"] > div:last-child').evaluate((element) => getComputedStyle(element).backgroundImage);
      expect(placeholder, 'a quiet fill sits behind the art while it loads').not.toBe('none');
      expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(before);
      expect(await layoutShift(page)).toBeLessThanOrEqual(0.1);
    });

    test('the layout shift with the image is within the 0.1 budget', async ({ page }) => {
      await watchLayoutShift(page);
      await page.goto(`/${locale}`, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready);

      expect(await layoutShift(page)).toBeLessThanOrEqual(0.1);
    });

    test('every lazy piece keeps its box when its image never arrives', async ({ page }) => {
      await watchLayoutShift(page);
      await page.route(/\/_next\/image/, (route) => route.abort());
      await page.route(isMedia, (route) => route.abort());
      await page.goto(`/${locale}`, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready);
      const before = await page.evaluate(() => document.documentElement.scrollHeight);
      await scrollThrough(page);
      await page.waitForLoadState('networkidle');

      const pieces = await page.locator('main img[loading="lazy"], footer img[src*="/_next/image"]').evaluateAll((images) =>
        (images as HTMLImageElement[]).map((image) => ({ failed: image.complete && image.naturalWidth === 0, height: image.getBoundingClientRect().height })),
      );
      // Ten pieces in main (six territories, three steps, Turismo Vivo) and the footer's horizon (its mark is a static SVG, not an optimised
      // image); with the media on, Turismo Vivo's photo replaces its piece and Method's and Infancia's photos join them
      expect(pieces).toHaveLength(mediaOn ? 13 : 11);
      for (const { failed, height } of pieces) {
        expect(failed, 'the piece really failed').toBe(true);
        expect(height, 'a failed piece keeps the height its file gives it').toBeGreaterThan(0);
      }
      expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(before);
      expect(await layoutShift(page)).toBeLessThanOrEqual(0.1);
    });

    test('the layout shift stays within 0.1 while the lazy art arrives', async ({ page }) => {
      await watchLayoutShift(page);
      await page.goto(`/${locale}`, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready);
      await scrollThrough(page);
      await page.waitForLoadState('networkidle');

      expect(await page.locator('main img, footer img').evaluateAll((images) => (images as HTMLImageElement[]).filter((image) => !image.complete).length)).toBe(0);
      expect(await layoutShift(page)).toBeLessThanOrEqual(0.1);
    });
  });
}

for (const locale of locales) {
  test(`/${locale} keeps every section in its column and every label in its button at 320 px`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(`/${locale}`);
    await page.evaluate(() => document.fonts.ready);

    // The page inset is 24 px a side: no text and no control may run past it, whatever a long word does. The bands' surfaces and
    // the hero art are full-bleed on purpose, so the check reads what sits in them
    const rights = await page
      .locator('main :is(h1, h2, h3, p, li, dt, dd, label, a, button, input)')
      .evaluateAll((elements) => elements.filter((element) => element.getClientRects().length > 0).map((element) => [element.textContent?.slice(0, 40), element.getBoundingClientRect().right] as const));
    for (const [text, right] of rights) expect(right, text ?? '').toBeLessThanOrEqual(296.01);
    const clipped = await page.locator('h1, .mantine-Button-label').evaluateAll((elements) => elements.filter((element) => element.scrollWidth > element.clientWidth).map((element) => element.textContent));
    expect(clipped, 'text wider than its box').toEqual([]);
  });
}

for (const locale of locales) {
  const { Prelaunch } = messages[locale];

  test.describe(`/${locale} reading and keyboard`, () => {
    test('the territories and the ways of working keep their list roles and the paragraphs keep a readable measure', async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`/${locale}`);

      // The territories are one named group; the lists are named by a heading or a visible label
      await expect(page.getByRole('main').locator('[role="group"][aria-label]')).toHaveCount(1);
      await expect(page.getByRole('main').locator('ul[role="list"][aria-label]')).toHaveCount(0);
      await expect(page.getByRole('list', { name: Prelaunch.thesis.approachLabel, exact: true }).getByRole('listitem')).toHaveCount(4);
      const leads = ['#hero-title + p', '#thesis-title + div p', '#tourism-title ~ p.t-body-lg', '#infancia-title + div > p', '#allies-title + p', '#list-title + p'];
      for (const selector of leads) {
        const paragraph = await page.locator(selector).first().boundingBox();
        if (!paragraph) throw new Error(`${selector} has no paragraph`);
        // 36em of the paragraph's own 18 px type is 648 px: about 70 characters a line (it was 48em, 864 px)
        expect(paragraph.width, selector).toBeLessThanOrEqual(649);
      }
    });

    test('tab goes from the hero button through the childhood and allies buttons and the policy link to the form, with a visible focus ring', async ({ page }) => {
      await page.goto(`/${locale}`);
      const cta = page.getByRole('link', { name: Prelaunch.cta, exact: true });
      await cta.focus();
      await page.keyboard.press('Tab');
      await page.keyboard.press('Shift+Tab');
      await expect(cta).toBeFocused();

      const ring = await cta.evaluate((element) => {
        const { outlineWidth, outlineStyle, outlineColor } = getComputedStyle(element);
        const probe = (color: string) => {
          const context = document.createElement('canvas').getContext('2d');
          if (!context) throw new Error('no canvas');
          context.fillStyle = color;
          context.fillRect(0, 0, 1, 1);
          const [red = 0, green = 0, blue = 0] = context.getImageData(0, 0, 1, 1).data;
          return [red, green, blue] satisfies Rgb;
        };
        return { width: Number.parseFloat(outlineWidth), style: outlineStyle, color: probe(outlineColor), page: probe(getComputedStyle(document.body).backgroundColor) };
      });
      expect(ring.style).not.toBe('none');
      expect(ring.width).toBeGreaterThanOrEqual(2);
      expect(contrastRatio(ring.color, ring.page)).toBeGreaterThanOrEqual(3);

      const expected = [
        '#allies',
        '#lista',
        // The childhood section's WhatsApp button, then its email link; then each route's, in the same order
        ...['infancia', ...routes].flatMap(() => ['whatsapp', 'email']),
        privacyPaths[locale],
        'INPUT',
      ];
      const order: string[] = [];
      for (let step = 0; step < expected.length; step++) {
        await page.keyboard.press('Tab');
        order.push(
          await page.evaluate(() => {
            const element = document.activeElement;
            return element?.getAttribute('href') ?? (element?.tagName === 'BUTTON' ? `button:${element.textContent?.trim()}` : (element?.tagName ?? ''));
          }),
        );
      }
      expect(order.map((href) => (href.startsWith('https://wa.me') ? 'whatsapp' : href.startsWith('mailto:') ? 'email' : href))).toEqual(expected);
    });
  });
}
