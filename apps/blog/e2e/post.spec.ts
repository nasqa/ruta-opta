import type { Locator, Page } from '@playwright/test';
import es from '../messages/es.json';
import { expect, fixtures, mediaBase, onceOnly, slowLine, test, watchShifts } from './support';

const { posts } = fixtures;

onceOnly();

test('the cover is a plain picture from the processed variants, sized and described', async ({ page }) => {
  await page.goto(`/es/blog/${posts.cover}`);
  const picture = page.locator('article picture').first();
  await expect(picture.locator('source[type="image/avif"]')).toHaveAttribute('srcset', new RegExp(`${mediaBase}covers/river-480.avif 480w, ${mediaBase}covers/river-960.avif 960w`));
  await expect(picture.locator('source[type="image/webp"]')).toHaveCount(1);
  const image = picture.locator('img');
  await expect(image).toHaveAttribute('alt', 'A sample canoe on a river at dusk');
  await expect(image).toHaveAttribute('width', '960');
  await expect(image).toHaveAttribute('height', '540');
  await expect(image).toHaveAttribute('fetchpriority', 'high');
  await expect(image).toHaveAttribute('src', `${mediaBase}covers/river-960.jpg`);
  await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth > 0)).toBe(true);
});

test('the byline lists the authors in order, each linking to their page', async ({ page }) => {
  await page.goto(`/es/blog/${posts.two}`);
  const byline = page.locator('article header').getByRole('link', { name: /Vale|Brook/ });
  await expect(byline).toHaveText(['Tomás Vale', 'Lena Brook']);
  await expect(byline.nth(0)).toHaveAttribute('href', '/es/blog/@tomas-vale');
  await expect(byline.nth(1)).toHaveAttribute('href', '/es/blog/@lena-brook');
  await expect(page.locator('article header').getByText(es.Post.by)).toBeVisible();
});

test('dates are formatted in Spanish, with no label while there is only one, and the format is the overline', async ({ page }) => {
  await page.goto(`/es/blog/${posts.cover}`);
  const header = page.locator('article header');
  await expect(header.getByText('17 de noviembre de 2026', { exact: true })).toBeVisible();
  await expect(header.getByText(es.Post.publishedOn)).toHaveCount(0);
  await expect(header.locator('time')).toHaveAttribute('datetime', '2026-11-17T16:00:00.000Z');
  await expect(header.getByText(es.Post.formats.report, { exact: true })).toBeVisible();
});

test('the line over the title says what the post is and is about: topics, then territories, and only a page with 3 posts is a link', async ({ page }) => {
  await page.goto(`/es/blog/${posts.cover}`);
  const terms = page.locator('article header ul li');
  // The primary topic (community stories) is first although learning paths sorts before it
  await expect(terms).toHaveText(['Community stories', 'Learning paths', 'Chocó']);
  // Community stories and Chocó each have fewer than 3 posts: no link to a page of one or two
  await expect(terms.nth(0).locator('a')).toHaveCount(0);
  await expect(terms.nth(1).locator('a')).toHaveAttribute('href', '/es/blog/tema/learning-paths');
  await expect(terms.nth(2).locator('a')).toHaveCount(0);
  await expect(page.getByRole('list', { name: es.Term.topicPlural })).toBeVisible();
  await expect(page.getByRole('list', { name: es.Term.territoryPlural })).toBeVisible();

  // The trail already leads to the primary topic when it has a page: it is not said twice
  await page.goto(`/es/blog/${posts.two}`);
  await expect(page.getByRole('navigation', { name: es.Breadcrumb.label }).getByRole('link', { name: 'Learning paths' })).toBeVisible();
  await expect(terms.filter({ hasText: 'Learning paths' })).toBeHidden();
});

test('the visible breadcrumb matches the BreadcrumbList and names a topic only when its page exists', async ({ page }) => {
  await page.goto(`/es/blog/${posts.two}`);
  const trail = page.getByRole('navigation', { name: es.Breadcrumb.label });
  await expect(trail.locator('li')).toHaveText([es.BlogIndex.title, 'Learning paths', 'Building a route together']);
  // Said to a screen reader and not drawn: the title is right under it
  await expect(trail.locator('[aria-current="page"]')).toHaveText('Building a route together');
  expect((await trail.locator('li').last().boundingBox())?.width ?? 0).toBeLessThanOrEqual(1);
  const markup = (await page.locator('script[type="application/ld+json"]').allTextContents()).map((json) => JSON.parse(json) as { '@type': string; itemListElement?: { name: string; position: number; item?: string }[] });
  const list = markup.find((entry) => entry['@type'] === 'BreadcrumbList');
  expect(list?.itemListElement?.map(({ name }) => name)).toEqual([es.BlogIndex.title, 'Learning paths', 'Building a route together']);
  expect(list?.itemListElement?.map(({ item }) => item)).toEqual([expect.stringMatching(/\/es\/blog$/), expect.stringMatching(/\/es\/blog\/tema\/learning-paths$/), undefined]);

  await page.goto(`/es/blog/${posts.cover}`);
  await expect(trail.locator('li')).toHaveText([es.BlogIndex.title, 'Stories from the river']);
});

test('a body with every node and mark renders as semantic HTML with safe links and a sized image', async ({ page }) => {
  await page.goto(`/es/blog/${posts.rich}`);
  // The body is the heading's parent
  const body = page.getByRole('heading', { level: 2, name: 'The stalls' }).locator('..');
  await expect(body.getByRole('heading', { level: 2, name: 'The stalls' })).toBeVisible();
  await expect(body.getByRole('heading', { level: 3, name: 'What to bring' })).toBeVisible();
  await expect(body.getByRole('link', { name: 'the sample guide' })).toHaveAttribute('href', 'https://example.org/guide');
  await expect(body.getByRole('link', { name: 'hello@example.org' })).toHaveAttribute('href', 'mailto:hello@example.org');
  await expect(body.getByRole('link', { name: '+57 300 000 0000' })).toHaveAttribute('href', 'tel:+573000000000');
  // Every link leaves with rel noopener and none opens a new window by itself
  for (const link of await body.getByRole('link').all()) {
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(link).not.toHaveAttribute('target', /.+/);
  }
  await expect(body.locator('ol > li')).toHaveCount(2);
  await expect(body.locator('ul > li strong em, ul > li em strong')).toHaveText('Patience');
  await expect(body.locator('hr')).toHaveCount(1);
  await expect(body.locator('br')).toHaveCount(1);
  const image = body.getByRole('img', { name: 'A sample market stall with fruit' });
  await expect(image).toHaveAttribute('src', `${mediaBase}body/market-800x450.jpg`);
  await expect(image).toHaveAttribute('width', '800');
  await expect(image).toHaveAttribute('height', '450');
  await expect(image).toHaveAttribute('loading', 'lazy');
});

// Where the page draws a picture, how wide its `sizes` say it is there, and whether it is the whole photo
const drawn = (image: Locator) =>
  image.evaluate((element: HTMLImageElement) => {
    const probe = document.createElement('div');
    const size = element.sizes.split(',').map((part) => part.trim()).find((part) => !part.startsWith('(') || matchMedia(part.slice(0, part.indexOf(')') + 1)).matches) ?? '';
    probe.style.width = size.replace(/^\([^)]*\)\s*/, '');
    document.body.append(probe);
    const declared = probe.getBoundingClientRect().width;
    probe.remove();
    const { x, y, width, height } = element.getBoundingClientRect();
    return { x, y, width, height, declared, whole: Math.abs(width / height - element.naturalWidth / element.naturalHeight) < 0.01, fits: document.documentElement.scrollWidth <= window.innerWidth };
  });

const boxOf = async (target: Locator) => {
  const box = await target.boundingBox();
  if (!box) throw new Error('not drawn');
  return { ...box, middle: box.x + box.width / 2, bottom: box.y + box.height };
};

const opened = async (page: Page, slug: string) => {
  await page.goto(`/es/blog/${slug}`);
  const image = page.locator('main article picture img').first();
  await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth > 0)).toBe(true);
  return { image, title: page.getByRole('heading', { level: 1 }), banner: page.getByRole('banner') };
};

test('a landscape cover lies under the title on the page\'s axis, wider than the text and never than the header; a phone has it first, from edge to edge', async ({ page }) => {
  const { image, title, banner } = await opened(page, posts.cover);
  const paragraph = page.locator('main article p').filter({ hasText: 'Evenings on the riverbank' });
  for (const width of [1280, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    const [cover, heading, text, header] = [await drawn(image), await boxOf(title), await boxOf(paragraph), await boxOf(banner)];
    // sizes tells the truth about the box at every width, the photo is never cropped, and nothing makes the page wider than the screen
    expect(Math.abs(cover.width - cover.declared), `sizes at ${width}`).toBeLessThanOrEqual(1);
    expect([cover.whole, cover.fits], `whole at ${width}`).toEqual([true, true]);
    for (const middle of [cover.x + cover.width / 2, heading.middle, text.middle]) expect(Math.abs(middle - width / 2), `one axis at ${width}`).toBeLessThanOrEqual(8);
    expect(text.width).toBeLessThanOrEqual(648);
    expect(cover.width).toBeGreaterThanOrEqual(text.width);
    expect(cover.width).toBeLessThanOrEqual(1152);
    if (width >= 576) {
      expect(cover.y, `under the title at ${width}`).toBeGreaterThan(heading.bottom);
      continue;
    }
    // A phone: against the header and both edges, and the title right under it
    expect([cover.x, cover.width], `edge to edge at ${width}`).toEqual([0, width]);
    expect(Math.abs(cover.y - header.bottom)).toBeLessThanOrEqual(1);
    expect(heading.y).toBeGreaterThan(cover.y + cover.height);
  }

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`/es/blog/${posts.rich}`);
  const photo = await boxOf(page.getByRole('img', { name: 'A sample market stall with fruit' }));
  expect(Math.abs(photo.middle - 640)).toBeLessThanOrEqual(8);
});

test('an upright cover stands beside the title on a desktop, whole and no taller than a laptop\'s screen; under it on a tablet, and first on a phone', async ({ page }) => {
  const { image, title, banner } = await opened(page, posts.upright);
  await expect(image).toHaveAttribute('alt', 'A sample doorway at dawn');
  await expect(image).toHaveAttribute('fetchpriority', 'high');
  const paragraph = page.locator('main article p').filter({ hasText: 'Field note 2:' });
  for (const width of [1280, 1024, 768, 390]) {
    await page.setViewportSize({ width, height: 800 });
    const [cover, heading, text, header] = [await drawn(image), await boxOf(title), await boxOf(paragraph), await boxOf(banner)];
    expect(Math.abs(cover.width - cover.declared), `sizes at ${width}`).toBeLessThanOrEqual(1);
    expect([cover.whole, cover.fits], `whole at ${width}`).toEqual([true, true]);
    expect(cover.height).toBeLessThanOrEqual(720);
    // Wherever the cover is, the text keeps the middle of the page
    expect(Math.abs(text.middle - width / 2)).toBeLessThanOrEqual(8);
    if (width >= 992) {
      // Side by side: the words start where the photo ends, in the middle of its height, and the text starts under both
      expect(heading.x, `beside at ${width}`).toBeGreaterThan(cover.x + cover.width);
      expect(heading.y).toBeGreaterThan(cover.y);
      expect(heading.bottom).toBeLessThan(cover.y + cover.height);
      expect(text.y).toBeGreaterThan(cover.y + cover.height);
    } else if (width >= 576) {
      expect(cover.y, `under the title at ${width}`).toBeGreaterThan(heading.bottom);
      expect(Math.abs(cover.x + cover.width / 2 - width / 2)).toBeLessThanOrEqual(8);
    } else {
      expect([cover.x, cover.width], `edge to edge at ${width}`).toEqual([0, width]);
      expect(Math.abs(cover.y - header.bottom)).toBeLessThanOrEqual(1);
      expect(heading.y).toBeGreaterThan(cover.y + cover.height);
    }
  }

  // Nothing stands between the cover and the title on a phone: the trail is not drawn, and its topic is in the line over the title instead, said once
  const trail = page.getByRole('navigation', { name: es.Breadcrumb.label });
  const topic = page.locator('article header').getByRole('link', { name: 'Learning paths' });
  await expect(trail).toBeHidden();
  await expect(topic).toBeVisible();
  await expect(page.getByRole('link', { name: 'Learning paths' })).toHaveCount(1);
  // What Safari's bars leave of an iPhone's screen holds the cover, that line and the first line of the title
  await page.setViewportSize({ width: 390, height: 664 });
  const firstLine = await title.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);

    return range.getClientRects()[0]?.bottom ?? Infinity;
  });
  expect(firstLine).toBeLessThanOrEqual(664);
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(trail.getByRole('link', { name: 'Learning paths' })).toBeVisible();
  await expect(topic).toBeHidden();
});

test('a stored body that fails the closed schema is not shown: no repaired content, no javascript: link, no iframe', async ({ page }) => {
  await page.goto(`/es/blog/${posts.broken}`);
  await expect(page.getByText(es.Post.bodyRefused)).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'A body the reader refuses' })).toBeVisible();
  await expect(page.locator('a[href^="javascript:"], iframe')).toHaveCount(0);
  await expect(page.getByText('click me')).toHaveCount(0);
});

test('what a reader can do about a post is one line of quiet controls, on the narrowest phone too, with nothing to draw a box around them', async ({ page }) => {
  await page.goto(`/es/blog/${posts.cover}`);
  const actions = page.getByRole('group', { name: es.Share.group });
  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    const controls = [actions.getByRole('button', { name: new RegExp(`^${es.Reactions.label}`) }), actions.getByRole('link', { name: es.Share.whatsappName }), actions.getByRole('button', { name: es.Share.copy })];
    const boxes = await Promise.all(controls.map((control) => control.boundingBox()));
    expect(new Set(boxes.map((box) => Math.round(box?.y ?? -1))).size, `one line at ${width}`).toBe(1);
    for (const box of boxes) expect(Math.min(box?.height ?? 0, box?.width ?? 0), `a thumb's target at ${width}`).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  // The post is over where the surface changes, not at a line
  const band = page.getByRole('region', { name: es.Post.related });
  const colours = await band.evaluate((element) => [getComputedStyle(element).backgroundColor, getComputedStyle(element.closest('main')?.parentElement ?? element).backgroundColor, getComputedStyle(element).borderTopWidth]);
  expect(colours[0]).not.toBe(colours[1]);
  expect(colours[2]).toBe('0px');
  await expect(band.getByRole('link', { name: es.Post.all })).toHaveAttribute('href', '/es/blog');
});

test('a post leads on to what is closest to it: its topic, then what shares its other topics and places', async ({ page }) => {
  // On local tourism in Valle del Cauca: the other post of that topic; the one that shares both; the one that shares the place
  await page.goto(`/es/blog/${posts.rich}`);
  const next = page.getByRole('region', { name: es.Post.related }).getByRole('heading', { level: 3 }).getByRole('link');
  await expect(next).toHaveText(['A week of local tourism', 'Building a route together', 'A body the reader refuses']);
});

test('WhatsApp is a plain link with the address of the post, and on a desktop its link is copied, said and shown to be', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text: string) => void ((window as unknown as { copied: string }).copied = text) }, configurable: true }));
  await page.goto(`/es/blog/${posts.cover}`);
  const address = `${new URL(page.url()).origin}/es/blog/${posts.cover}`;
  const actions = page.getByRole('group', { name: es.Share.group });
  const whatsapp = actions.getByRole('link', { name: es.Share.whatsappName });
  const href = (await whatsapp.getAttribute('href')) ?? '';
  expect(href.startsWith('https://wa.me/?text=')).toBe(true);
  expect(decodeURIComponent(href)).toContain(`Stories from the river ${address}`);
  await expect(whatsapp).toHaveAttribute('rel', 'noopener noreferrer');

  await actions.getByRole('button', { name: es.Share.copy }).click();
  await expect(actions.getByRole('button', { name: es.Share.copied })).toBeVisible();
  await expect(actions.getByRole('status').filter({ hasText: es.Share.copied })).toBeAttached();
  expect(await page.evaluate(() => (window as unknown as { copied: string }).copied)).toBe(address);
  await expect(actions.getByRole('button', { name: es.Share.copy })).toBeVisible();
});

test('a copy the browser refuses is said to have failed', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('refused')) }, configurable: true }));
  await page.goto(`/es/blog/${posts.cover}`);
  await page.getByRole('button', { name: es.Share.copy }).click();
  await expect(page.getByRole('button', { name: es.Share.failed })).toBeVisible();
});

test('a phone gets its own share sheet, with the title and the address', async ({ browser }) => {
  const page = await (await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })).newPage();
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: async (data: ShareData) => void ((window as unknown as { shared: ShareData }).shared = data), configurable: true });
  });
  await page.goto(`/es/blog/${posts.cover}`);
  await page.getByRole('button', { name: es.Share.share }).click();
  expect(await page.evaluate(() => (window as unknown as { shared: ShareData }).shared)).toEqual({ title: 'Stories from the river', url: `${new URL(page.url()).origin}/es/blog/${posts.cover}` });
  await page.context().close();
});

// The cover and a body image carry their width and height, and the column does not take its width from an image, so the text around them does not
// move when they arrive (CLS under 0.1 is the budget's bar), nor when one is missing (a deleted media object): the box stays
for (const slug of [posts.cover, posts.upright, posts.rich]) {
  for (const media of ['loads', 'is missing'] as const) {
    test(`the pictures of ${slug} shift nothing when the media ${media}`, async ({ page }) => {
      if (media === 'is missing') await page.route(`${mediaBase}**`, (route) => route.abort());
      const shifts = await watchShifts(page);
      await page.goto(`/es/blog/${slug}`);
      for (const image of await page.locator('article img').all()) {
        await image.scrollIntoViewIfNeeded();
        await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.complete)).toBe(true);
      }
      await page.waitForLoadState('networkidle');
      const { total, said } = await shifts();
      expect(total, said).toBeLessThan(0.1);
    });
  }
}

// The browser may draw a page before the end of it has arrived. What is drawn stays where it is, with less motion asked for too: the cover is waited for all
// the same. Its fonts never come here, so only the layout can move
for (const [where, cut] of [['after the title', '</h1>'], ['at its first picture', '<picture'], ['before what to read next', '<section data-band']] as const) {
  for (const slug of [posts.cover, posts.upright, posts.rich]) {
    test(`${slug} stays in place while the rest of it arrives, when it stops ${where}`, async ({ page }) => {
      const { line, base } = await slowLine(`/es/blog/${slug}`, cut);
      try {
        await page.route('**/*.woff2', (route) => route.abort());
        await page.emulateMedia({ reducedMotion: 'reduce' });
        const shifts = await watchShifts(page);
        for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 844 }]) {
          await page.setViewportSize(viewport);
          await page.goto(`${base}/es/blog/${slug}`, { waitUntil: 'networkidle' });
          const { total, said } = await shifts();
          expect(total, `${viewport.width} px, ${said}`).toBeLessThan(0.01);
        }
      } finally {
        line.closeAllConnections();
        line.close();
      }
    });
  }
}

// app/[locale]/font-fallbacks.css: the lines break in the same places before and after the fonts arrive
test('a list and a post stay in place when their fonts come late', async ({ page }) => {
  await page.route('**/*.woff2', async (route) => {
    await page.waitForTimeout(700);
    await route.continue();
  });
  const shifts = await watchShifts(page);
  for (const path of ['/tema/learning-paths', `/${posts.cover}`, `/${posts.rich}`]) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/es/blog${path}`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    const { total, said } = await shifts();
    expect(total, `${path}, ${said}`).toBeLessThan(0.03);
  }
});
