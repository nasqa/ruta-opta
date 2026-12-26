import { randomUUID } from 'node:crypto';
import type { Page, Route } from '@playwright/test';
import sharp from 'sharp';
import es from '../messages/es.json';
import { openPost, paragraph } from './desk-support';
import { bodyOf, expect, test, wcagViolations, watchShifts, withDb } from './support';

// A picture of the desk keeps its place while it is on its way and when it never comes: the box, the badge and the buttons are where they would be with it
const { photo, cover: coverWords } = es.Editor;
const files = /\/media\/[^/]+\.(webp|jpg)$/;
const shapes = { landscape: [1600, 1000], panorama: [1600, 400], upright: [900, 1200] } as const;
type Shape = keyof typeof shapes;

const drawn = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: { r: 120, g: 140, b: 110 } } }).webp().toBuffer();
const answers = {
  missing: (route: Route) => route.fulfill({ status: 404 }),
  aborted: (route: Route) => route.abort(),
};

// A post with this cover and the same picture in its text
const illustrated = async (page: Page, id: string, shape: Shape, alt: string) => {
  const [width, height] = shapes[shape];
  const mediaId = randomUUID();
  await withDb(async (db) => {
    await db.query("insert into media_assets (id, owner_user_id, post_id, kind, status, variants, width, height) select $1, created_by_id, id, 'upload', 'ready', $3, $4, $5 from posts where id = $2", [mediaId, id, JSON.stringify([{ key: `staged/${mediaId}/${width}.webp`, width, height, format: 'webp', bytes: 1 }]), width, height]);
    await db.query('update posts set cover_media_id = $2, cover_alt = $3, body = $4 where id = $1', [id, mediaId, alt, JSON.stringify({ type: 'doc', content: [paragraph('Antes.'), { type: 'image', attrs: { mediaId, alt, width, height } }, paragraph('Después.')] })]);
  });

  return { mediaId, ratio: width / height };
};
const coverOf = (page: Page) => page.locator('[data-picture]').filter({ has: page.getByTestId('cover'), visible: true });
const photoOf = (page: Page) => bodyOf(page).locator('[data-picture]').filter({ visible: true });
const boxOf = async (page: Page, what: 'cover' | 'photo') => (await (what === 'cover' ? coverOf(page) : photoOf(page)).boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };

// The badge on one line, and nothing of what lies on a picture over anything else of it or out of it
const tidy = async (page: Page) => {
  const stages = page.locator('[data-stage]').filter({ visible: true });
  expect(await stages.count()).toBeGreaterThan(0);
  for (const stage of await stages.all()) {
    const { apart, inside, oneLine } = await stage.evaluate((element) => {
      const around = element.getBoundingClientRect();
      const parts = [...element.querySelectorAll('button, [data-missing-words]')].filter((each) => each.checkVisibility()).map((each) => each.getBoundingClientRect());
      const badge = element.querySelector('button[data-opens]');
      const words = document.createRange();
      if (badge) words.selectNodeContents(badge);

      const middles = [...words.getClientRects()].filter(({ height, width }) => height > 0 && width > 0).map(({ top, height }) => top + height / 2);

      return {
        apart: parts.every((one, index) => parts.slice(index + 1).every((other) => one.right <= other.left + 0.5 || other.right <= one.left + 0.5 || one.bottom <= other.top + 0.5 || other.bottom <= one.top + 0.5)),
        inside: parts.every((part) => part.left >= around.left - 0.5 && part.right <= around.right + 0.5 && part.top >= around.top - 0.5 && part.bottom <= around.bottom + 0.5),
        oneLine: !badge || Math.max(...middles) - Math.min(...middles) < 8,
      };
    });
    expect({ apart, inside, oneLine }).toEqual({ apart: true, inside: true, oneLine: true });
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
};

for (const [how, answer] of Object.entries(answers)) {
  for (const narrow of [false, true]) {
    test(`a picture that never comes (${how}) leaves its box, says so, and its badge and buttons keep apart${narrow ? ', at 320 px too' : ''}`, async ({ page, baseURL }, info) => {
      test.skip(narrow && !info.project.use.isMobile, 'a phone may be this narrow');
      test.slow();
      // Before anything else: Playwright's WebKit does not close a page whose size changes once a photo has been chosen
      if (narrow) await page.setViewportSize({ width: 320, height: 800 });
      const { id } = await openPost(page, info, baseURL, `${how}-${narrow ? 320 : 0}`);
      await page.route(files, answer);
      for (const shape of Object.keys(shapes) as Shape[]) {
        for (const alt of ['', 'Un camino de montaña']) {
          const { ratio } = await illustrated(page, id, shape, alt);
          await page.reload();
          await expect(coverOf(page).getByText(photo.missing)).toBeVisible();
          await expect(photoOf(page).getByText(photo.missing)).toBeVisible();
          await tidy(page);
          // A panorama is as tall as what lies on it needs; any other is the picture's own shape
          if (shape !== 'panorama') {
            const box = await boxOf(page, 'cover');
            expect(Math.abs(box.width / box.height - ratio), shape).toBeLessThan(0.12);
          }
          // Chosen, the photo has its buttons over it
          await photoOf(page).click({ position: { x: 24, y: 24 } });
          await expect(bodyOf(page).getByRole('button', { name: photo.more })).toBeVisible();
          await tidy(page);
        }
      }
      expect(await wcagViolations(page)).toEqual([]);
      await expect(page.getByRole('button', { name: coverWords.change })).toBeVisible();
    });
  }
}

test('a slow picture has its place from the start: nothing moves when it arrives', async ({ page, baseURL }, info) => {
  const { id } = await openPost(page, info, baseURL, 'picture-slow');
  await illustrated(page, id, 'landscape', 'Un camino de montaña');
  const body = await drawn(...shapes.landscape);
  let send = () => {};
  const asked = new Promise<void>((done) => (send = done));
  await page.route(files, async (route) => {
    await asked;
    await route.fulfill({ status: 200, contentType: 'image/webp', body });
  });
  const shifts = await watchShifts(page);
  await page.goto(`/es/blog/escritorio/${id}`, { waitUntil: 'commit' });
  await expect(bodyOf(page)).toBeVisible();
  await expect(coverOf(page)).toHaveAttribute('data-picture', 'loading');
  await tidy(page);
  await expect.poll(() => page.evaluate(() => document.fonts.status)).toBe('loaded');
  const before = { cover: await boxOf(page, 'cover'), photo: await boxOf(page, 'photo'), moved: (await shifts()).total };
  expect(Math.abs(before.cover.width / before.cover.height - 1.6)).toBeLessThan(0.02);
  send();
  await expect(coverOf(page)).toHaveAttribute('data-picture', 'ready');
  await expect(photoOf(page)).toHaveAttribute('data-picture', 'ready');
  expect({ cover: await boxOf(page, 'cover'), photo: await boxOf(page, 'photo') }).toEqual({ cover: before.cover, photo: before.photo });
  const after = await shifts();
  expect(after.total - before.moved, after.said).toBe(0);
  await tidy(page);
});

test('a picture that fails late, once the page is alive, says so too', async ({ page, baseURL }, info) => {
  const { id } = await openPost(page, info, baseURL, 'picture-late');
  await illustrated(page, id, 'upright', '');
  let send = () => {};
  const asked = new Promise<void>((done) => (send = done));
  await page.route(files, (route) => asked.then(() => route.abort()));
  await page.goto(`/es/blog/escritorio/${id}`, { waitUntil: 'commit' });
  await expect(bodyOf(page)).toBeVisible();
  const before = await boxOf(page, 'photo');
  send();
  await expect(photoOf(page).getByText(photo.missing)).toBeVisible();
  expect(await boxOf(page, 'photo')).toEqual(before);
});

test('in the list a cover that never comes is an icon in the same place', async ({ page, baseURL }, info) => {
  const { id, title } = await openPost(page, info, baseURL, 'picture-list');
  await illustrated(page, id, 'landscape', '');
  await page.route(files, answers.missing);
  await page.goto('/es/blog/escritorio');
  const picture = page.getByRole('row').filter({ hasText: title }).locator('[data-picture]');
  await expect(picture).toHaveAttribute('data-picture', 'failed');
  await expect(picture.locator('svg')).toBeVisible();
  const box = await picture.boundingBox();
  expect(Math.abs((box?.width ?? 0) / (box?.height ?? 1) - 1.5)).toBeLessThan(0.05);
});
