import { expect, type Page, test as base } from '@playwright/test';

// The server sends a page in parts, each in a hidden <div hidden id="S:…"> that React puts in its place. When the browser has drawn a part before that, the hidden copy
// stays for a moment more: nobody sees it, but a selector that reads the document finds everything twice. So opening a page, for every spec, ends when no copy is left.
// A spec that looks at a page while it arrives asks for { waitUntil: 'commit' }, and gets it as it is
const arrived = (page: Page) => expect(page.locator('div[hidden][id^="S:"]'), 'parts of the page the server sent and React has not put in place').toHaveCount(0);

export const test = base.extend({
  page: async ({ page }, provide) => {
    const [goto, reload] = [page.goto.bind(page), page.reload.bind(page)];
    page.goto = async (url, options) => {
      const response = await goto(url, options);
      if (options?.waitUntil !== 'commit') await arrived(page);

      return response;
    };
    page.reload = async (options) => {
      const response = await reload(options);
      if (options?.waitUntil !== 'commit') await arrived(page);

      return response;
    };
    await provide(page);
  },
});
