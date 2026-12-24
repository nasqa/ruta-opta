import es from '../messages/es.json';
import { expect, fixtures, mediaBase, test } from './support';

const { posts, authors, topics, territories } = fixtures;
const withCover = [
  { list: 'the index', path: '/es/blog' },
  { list: 'the author', path: `/es/blog/@${authors.lena}` },
  { list: 'the topic', path: `/es/blog/tema/${topics.stories}` },
  { list: 'the territory', path: `/es/blog/territorio/${territories.choco}` },
  { list: 'the related posts', path: `/es/blog/${posts.broken}` },
];

for (const { list, path } of withCover) {
  test(`${list} shows a post's cover as decoration, sized before it loads, and a post without one as text alone`, async ({ page }, info) => {
    await page.goto(path);
    const items = page.locator('main li > article');
    const item = items.filter({ has: page.locator(`a[href="/es/blog/${posts.cover}"]`) });
    const image = item.locator('picture img');
    await expect(image).toHaveCount(1);
    // The title beside it names the post, so the picture is not announced
    await expect(image).toHaveAttribute('alt', '');
    await expect(image).toHaveAttribute('width', '960');
    await expect(image).toHaveAttribute('height', '540');
    await expect(image).toHaveAttribute('src', `${mediaBase}covers/river-960.jpg`);
    await image.scrollIntoViewIfNeeded();
    await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth)).toBeGreaterThan(0);
    // sizes tells the truth about the box, so the browser neither blurs it nor downloads a bigger file than it needs
    const { box, declared } = await image.evaluate((element: HTMLImageElement) => {
      const probe = document.createElement('div');
      const size = element.sizes.split(',').map((part) => part.trim()).find((part) => !part.startsWith('(') || matchMedia(part.slice(0, part.indexOf(')') + 1)).matches) ?? '';
      probe.style.width = size.replace(/^\([^)]*\)\s*/, '');
      document.body.append(probe);
      const width = probe.getBoundingClientRect().width;
      probe.remove();
      return { box: element.getBoundingClientRect().width, declared: width };
    });
    expect(Math.abs(box - declared)).toBeLessThanOrEqual(16);
    // Only a picture at the top of its page is fetched before the reader gets to it
    const first = await items.first().evaluate((element, slug) => element.querySelector(`a[href="/es/blog/${slug}"]`) !== null, posts.cover);
    await expect(image).toHaveAttribute('loading', first && list !== 'the related posts' ? 'eager' : 'lazy');
    // On a phone, and in any list but the home's, a row: the words first and the picture at their right. On the home's grid, the picture over the words
    const words = await item.getByRole('heading').boundingBox();
    const picture = await image.boundingBox();
    if (!info.project.name.startsWith('phone') && (list === 'the index' || list === 'the related posts')) expect(words?.y ?? 0).toBeGreaterThan((picture?.y ?? 0) + (picture?.height ?? 0));
    else expect(picture?.x ?? 0).toBeGreaterThanOrEqual((words?.x ?? 0) + (words?.width ?? 0));
    // One without a photo is a surface with words, never an empty box
    const plain = items.filter({ hasNot: page.locator('picture') }).first();
    expect(await plain.evaluate((element) => getComputedStyle(element).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
    await expect(plain.locator('img, svg')).toHaveCount(0);
    await page.screenshot({ path: info.outputPath('list.png'), fullPage: true, animations: 'disabled' });
  });
}

test('the whole card opens the post, and the author stays a link of its own', async ({ page }, info) => {
  const press = (x: number, y: number) => (info.project.name.startsWith('phone') ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
  const card = page.getByRole('article').filter({ has: page.locator(`a[href="/es/blog/${posts.cover}"]`) });
  const middleOf = async (target: ReturnType<typeof card.locator>) => {
    await target.scrollIntoViewIfNeeded();
    const box = await target.boundingBox();
    if (!box) throw new Error('nothing to press');
    return [box.x + box.width / 2, box.y + box.height / 2] as const;
  };
  // Pressed where a finger lands, not through the element: whatever is on top there is what answers
  for (const part of [card.locator('picture img'), card.getByText('A sample community gathers on the riverbank'), card.getByRole('heading'), card.getByText(es.Post.formats.report, { exact: true }), card.locator('time')]) {
    await page.goto('/es/blog');
    await press(...(await middleOf(part)));
    await page.waitForURL(`**/es/blog/${posts.cover}`);
  }
  await page.goto('/es/blog');
  await press(...(await middleOf(card.getByRole('link', { name: 'Lena Brook' }))));
  await page.waitForURL(`**/es/blog/@${authors.lena}`);
});

test('a card is one stop of the keyboard for the post and one for each author, with the ring around the card', async ({ page }) => {
  await page.goto('/es/blog');
  expect(await page.locator('a a').count()).toBe(0);
  const card = page.getByRole('article').filter({ has: page.locator(`a[href="/es/blog/${posts.cover}"]`) });
  await expect(card.locator('a, button, [tabindex]')).toHaveCount(2);
  await expect(card.getByRole('link', { name: 'Stories from the river', exact: true })).toHaveCount(1);

  const ring = () =>
    card.getByRole('heading').getByRole('link').evaluate((link) => {
      const style = getComputedStyle(link, '::after');
      return { drawn: style.outlineStyle !== 'none' && style.outlineWidth !== '0px', width: Number.parseFloat(style.width), height: Number.parseFloat(style.height) };
    });
  expect((await ring()).drawn).toBe(false);
  await card.getByRole('heading').getByRole('link').focus();
  await page.keyboard.press('Tab');
  await expect(card.getByRole('link', { name: 'Lena Brook' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  const around = await ring();
  const box = await card.boundingBox();
  expect(around.drawn).toBe(true);
  // As big as the card, but for the hairline over it
  expect(Math.abs(around.width - (box?.width ?? 0))).toBeLessThanOrEqual(2);
  expect(Math.abs(around.height - (box?.height ?? 0))).toBeLessThanOrEqual(2);
  await page.keyboard.press('Enter');
  await page.waitForURL(`**/es/blog/${posts.cover}`);
});

test('the card answers the pointer and the press', async ({ page }, info) => {
  test.skip(info.project.name.startsWith('phone'), 'a finger does not hover');
  await page.goto('/es/blog');
  const card = page.getByRole('article').filter({ has: page.locator(`a[href="/es/blog/${posts.cover}"]`) });
  const title = card.getByRole('heading').getByRole('link');
  const look = () => title.evaluate((link) => ({ line: getComputedStyle(link).textDecorationLine, lineColour: getComputedStyle(link).textDecorationColor, colour: getComputedStyle(link).color }));
  const rest = await look();
  // A link says it is one before anything touches it
  expect(rest.line).toBe('underline');
  // The pointer over the picture is over the link that covers it
  await card.scrollIntoViewIfNeeded();
  const over = await card.locator('picture img').boundingBox();
  await page.mouse.move((over?.x ?? 0) + 40, (over?.y ?? 0) + 40);
  const hovered = await look();
  expect(hovered.lineColour).not.toBe(rest.lineColour);
  await page.mouse.down();
  expect((await look()).colour).not.toBe(hovered.colour);
  await page.mouse.move(0, 0);
  await page.mouse.up();
});
