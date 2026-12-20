import AxeBuilder from '@axe-core/playwright';
import { expect, test as base, type Page } from '@playwright/test';
import sharp from 'sharp';
import { mediaBase } from '../scripts/e2e-data.mjs';

export { expect };
export { fixtures, mediaBase } from '../scripts/e2e-data.mjs';

export const port = Number(process.env.E2E_PORT ?? 3400);
export const origin = `http://localhost:${port}`;
export const databaseUrl = `postgres://postgres@127.0.0.1:${port + 2000}/postgres`;

// The object store's address never resolves, so the browser is answered here: a plain picture in the format the key names, sized by the key
// (`-960.`, `-800x450.`; 16:9 otherwise, the OG card 1200 by 630). Nothing leaves the machine
const picture = async (pathname: string) => {
  const [, width, height] = /-(\d+)(?:x(\d+))?\.\w+$/.exec(pathname) ?? [];
  const og = pathname.startsWith('/og/');
  const w = og ? 1200 : Number(width ?? 640);
  const h = og ? 630 : Number(height ?? Math.round((w * 9) / 16));
  const extension = pathname.split('.').pop() ?? '';
  const format = ({ avif: 'avif', webp: 'webp', jpg: 'jpeg', jpeg: 'jpeg', png: 'png' } as Record<string, 'avif' | 'webp' | 'jpeg' | 'png'>)[extension];
  if (!format) return undefined;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#8a9b7e"/><circle cx="${w / 2}" cy="${h / 2}" r="${h / 4}" fill="#f4efe6"/></svg>`;

  return { body: await sharp(Buffer.from(svg)).toFormat(format).toBuffer(), contentType: `image/${format}` };
};

export const test = base.extend({
  context: async ({ context }, provide) => {
    await context.route(`${mediaBase}**`, async (route) => {
      const found = await picture(new URL(route.request().url()).pathname);
      return found ? route.fulfill({ status: 200, ...found }) : route.fulfill({ status: 404 });
    });
    await provide(context);
  },
});

export const wcagViolations = async (page: Page) =>
  (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()).violations;

// What a status, a header or the markup says does not depend on the viewport or the colour scheme: those specs run on one project
export const onceOnly = () =>
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-light', 'the same on every project: it runs once');
  });
