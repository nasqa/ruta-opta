import { expect, fixtures, onceOnly, origin, test } from './support';

onceOnly();

test('the feed is RSS 2.0 with the 20 newest posts, escaped, with absolute permalinks', async ({ request }) => {
  const response = await request.get('/es/blog/feed.xml');
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toBe('application/rss+xml; charset=utf-8');
  const xml = await response.text();
  expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"')).toBe(true);
  // 16 sample posts, fewer than the 20 the feed holds, so all of them
  expect(xml.match(/<item>/g)).toHaveLength(fixtures.filler + 6);
  expect(xml).toContain(`<guid isPermaLink="true">${origin}/es/blog/${fixtures.posts.cover}</guid>`);
  expect(xml).toContain('<dc:creator>Tomás Vale</dc:creator><dc:creator>Lena Brook</dc:creator>');
  expect(xml).toContain(`<atom:link href="${origin}/es/blog/feed.xml" rel="self" type="application/rss+xml"/>`);
  // Newest first
  expect(xml.indexOf('A body the reader refuses')).toBeLessThan(xml.indexOf('Field note 1<'));
  // No post is in the feed with its body: a summary only
  expect(xml).not.toContain('Evenings on the riverbank');
  // Nothing from a refused body, and no unescaped markup
  expect(xml).not.toContain('javascript:');
});

test('the sitemap is a valid, empty urlset while indexing is off', async ({ request }) => {
  const response = await request.get('/es/blog/sitemap.xml');
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toBe('application/xml; charset=utf-8');
  expect(await response.text()).toBe(
    '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"></urlset>',
  );
});
