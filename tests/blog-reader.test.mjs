import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { eq, ne } from 'drizzle-orm';
import './support/next-resolution.mjs';

const blog = join(import.meta.dirname, '../apps/blog');
const { rssFeed, sitemapXml } = await import(join(blog, 'src/modules/reader/feeds.ts'));
const { toCover } = await import(join(blog, 'src/modules/reader/cover.ts'));

const { coverPlace, photoShapeOf, shapeOf } = await import(join(blog, 'src/modules/reader/picture-shape.ts'));
const { markCrops } = await import(join(blog, 'src/modules/reader/mark-crops.ts'));
const { relatedOrder } = await import(join(blog, 'src/modules/reader/related-order.ts'));
const { readingMinutes } = await import(join(blog, 'src/modules/reader/reading-time.ts'));

const absolute = (path) => `https://blog.example.org${path}`;
const entry = (overrides = {}) => ({
  id: '1',
  slug: 'a-post',
  title: 'A post',
  summary: 'What it says.',
  format: 'story',
  publishedAt: new Date('2026-11-03T14:00:00Z'),
  updatedAt: new Date('2026-11-04T09:30:00Z'),
  authors: [{ id: 'a', handle: 'lena', displayName: 'Lena Brook' }],
  ...overrides,
});
const feed = (entries) =>
  rssFeed({ title: 'Blog', description: 'Posts', language: 'es', entries, selfPath: '/es/blog/feed.xml', homePath: '/es/blog', postPath: (slug) => `/es/blog/${slug}`, absolute });

test('the feed carries one item per post, with an absolute permalink, an RFC 822 date and the summary', () => {
  const xml = feed([entry()]);
  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?><rss version="2\.0"/);
  assert.match(xml, /<guid isPermaLink="true">https:\/\/blog\.example\.org\/es\/blog\/a-post<\/guid>/);
  assert.match(xml, /<pubDate>Tue, 03 Nov 2026 14:00:00 GMT<\/pubDate>/);
  assert.match(xml, /<lastBuildDate>Wed, 04 Nov 2026 09:30:00 GMT<\/lastBuildDate>/);
  assert.match(xml, /<description>What it says\.<\/description>/);
  assert.match(xml, /<atom:link href="https:\/\/blog\.example\.org\/es\/blog\/feed\.xml" rel="self"/);
  assert.equal(xml.match(/<dc:creator>/g)?.length, 1);
});

test('every co-author is a creator, in byline order', () => {
  const xml = feed([entry({ authors: [{ id: 'b', handle: 'tomas', displayName: 'Tomás Vale' }, { id: 'a', handle: 'lena', displayName: 'Lena Brook' }] })]);
  assert.match(xml, /<dc:creator>Tomás Vale<\/dc:creator><dc:creator>Lena Brook<\/dc:creator>/);
});

test('markup in a title, a summary or a name is escaped, never parsed', () => {
  const xml = feed([entry({ title: 'Tom & <b>Jerry</b> "quoted" it\'s', summary: ']]></description><script>x</script>', authors: [{ id: 'a', handle: 'x', displayName: '<Lena>' }] })]);
  assert.ok(xml.includes('<title>Tom &amp; &lt;b&gt;Jerry&lt;/b&gt; &quot;quoted&quot; it&apos;s</title>'));
  assert.ok(xml.includes('<description>]]&gt;&lt;/description&gt;&lt;script&gt;x&lt;/script&gt;</description>'));
  assert.ok(xml.includes('<dc:creator>&lt;Lena&gt;</dc:creator>'));
  assert.equal(xml.includes('<script>'), false);
});

test('control characters XML 1.0 forbids are dropped, so one bad character cannot invalidate the feed', () => {
  const xml = feed([entry({ title: 'A\u0000B\u0008C\u000bD\u001fE\tF\nG' })]);
  assert.ok(xml.includes('<title>ABCDE\tF\nG</title>'));
});

test('a feed with no posts is a valid channel with no build date', () => {
  const xml = feed([]);
  assert.equal(xml.includes('<item>'), false);
  assert.equal(xml.includes('lastBuildDate'), false);
  assert.ok(xml.endsWith('</channel></rss>'));
});

const pathOf = ({ kind, slug }) => (kind === 'index' ? '/es/blog' : `/es/blog/${kind}/${slug}`);

test('the sitemap lists absolute addresses with their last modification', () => {
  const xml = sitemapXml({ entries: [{ kind: 'post', slug: 'a-post', lastModified: new Date('2026-11-04T09:30:00Z') }, { kind: 'index', slug: '', lastModified: null }], pathOf, absolute });
  assert.ok(xml.includes('<url><loc>https://blog.example.org/es/blog/post/a-post</loc><lastmod>2026-11-04T09:30:00.000Z</lastmod></url>'));
  assert.ok(xml.includes('<url><loc>https://blog.example.org/es/blog</loc></url>'));
});

test('an empty sitemap is a valid, empty urlset, and an address with & is escaped', () => {
  assert.equal(
    sitemapXml({ entries: [], pathOf, absolute }),
    '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"></urlset>',
  );
  const xml = sitemapXml({ entries: [{ kind: 'post', slug: 'a&b', lastModified: null }], pathOf, absolute });
  assert.ok(xml.includes('/es/blog/post/a&amp;b</loc>'));
});

test('a post\'s cover is named in its entry with Google\'s image extension, escaped; an entry without pictures has no image tag', () => {
  const xml = sitemapXml({
    entries: [
      { kind: 'post', slug: 'a-post', lastModified: new Date('2026-11-04T09:30:00Z'), images: ['https://media.example.org/media/c/1600.jpg?v=1&x=2'] },
      { kind: 'post', slug: 'bare', lastModified: null, images: [] },
      { kind: 'index', slug: '', lastModified: null },
    ],
    pathOf,
    absolute,
  });
  assert.ok(
    xml.includes(
      '<url><loc>https://blog.example.org/es/blog/post/a-post</loc><lastmod>2026-11-04T09:30:00.000Z</lastmod><image:image><image:loc>https://media.example.org/media/c/1600.jpg?v=1&amp;x=2</image:loc></image:image></url>',
    ),
  );
  assert.ok(xml.includes('<url><loc>https://blog.example.org/es/blog/post/bare</loc></url>'));
  assert.equal(xml.match(/<image:image>/g)?.length, 1);
});

const variant = (key, width, format) => ({ key, width, height: Math.round((width * 9) / 16), format, bytes: 1 });
const urlOf = (key) => `https://media.example.org/${key}`;

test('a cover offers the best formats as sources and the most compatible one as the image, smallest variant first', () => {
  const cover = toCover(
    { alt: 'A river', variants: [variant('a-960.jpg', 960, 'jpeg'), variant('a-480.avif', 480, 'avif'), variant('a-960.avif', 960, 'avif'), variant('a-960.webp', 960, 'webp'), variant('a-480.jpg', 480, 'jpeg')] },
    urlOf,
  );
  assert.deepEqual(cover, {
    alt: 'A river',
    width: 960,
    height: 540,
    sources: [
      { type: 'image/avif', srcSet: 'https://media.example.org/a-480.avif 480w, https://media.example.org/a-960.avif 960w' },
      { type: 'image/webp', srcSet: 'https://media.example.org/a-960.webp 960w' },
    ],
    fallback: { src: 'https://media.example.org/a-960.jpg', srcSet: 'https://media.example.org/a-480.jpg 480w, https://media.example.org/a-960.jpg 960w' },
  });
});

test('a format the page does not know never reaches it, and no address means no cover', () => {
  const only = toCover({ alt: '', variants: [variant('a.jxl', 960, 'jxl'), variant('a.jpg', 960, 'jpeg')] }, urlOf);
  assert.deepEqual(only?.sources, []);
  assert.equal(only?.fallback.src, 'https://media.example.org/a.jpg');
  assert.equal(toCover({ alt: '', variants: [variant('a.jxl', 960, 'jxl')] }, urlOf), null);
  assert.equal(toCover({ alt: '', variants: [] }, urlOf), null);
  assert.equal(toCover({ alt: '', variants: [variant('a.jpg', 960, 'jpeg')] }, () => null), null);
});

const text = (value, marks) => ({ type: 'text', text: value, ...(marks && { marks }) });
const block = (type, ...content) => ({ type, content });
const words = (count) => Array.from({ length: count }, () => 'camino').join(' ');

test('the minutes of reading come from the words of the body, at 200 a minute, and are never less than one', () => {
  const doc = (...content) => block('doc', ...content);
  assert.equal(readingMinutes(doc()), 1);
  assert.equal(readingMinutes(doc(block('paragraph', text('Hola')))), 1);
  assert.equal(readingMinutes(doc(block('paragraph', text(words(400))))), 2);
  // Lists, quotes and headings count too; a word split by a mark is one word, and blocks do not run into each other
  assert.equal(readingMinutes(doc(block('heading', text(words(100))), block('blockquote', block('paragraph', text(words(100)))), block('bulletList', block('listItem', block('paragraph', text(words(100))))))), 2);
  const split = doc(...Array.from({ length: 300 }, () => block('paragraph', text('ca'), text('mino', [{ type: 'bold' }]))));
  assert.equal(readingMinutes(split), 2);
  // A stored body is read as it is: what is not text, or not a body, is no words
  for (const odd of [null, undefined, 'text', 7, [], { type: 'doc', content: 'x' }, { type: 'doc', content: [null, { type: 'image', attrs: { alt: words(900) } }] }]) assert.equal(readingMinutes(odd), 1);
});

test('a photo is drawn by its shape: a camera\'s 4:3 is landscape however it was rounded, and an upright one is never as wide as the text', () => {
  assert.deepEqual([[1600, 900], [1600, 1200], [1024, 769]].map(([w, h]) => shapeOf(w, h)), ['landscape', 'landscape', 'landscape']);
  assert.deepEqual([[1000, 1000], [1600, 1648]].map(([w, h]) => shapeOf(w, h)), ['square', 'square']);
  assert.deepEqual([[1200, 1600], [1600, 2400], [1080, 1920]].map(([w, h]) => shapeOf(w, h)), ['portrait', 'portrait', 'tall']);
});

test('a cover is the largest box of its own shape that its place, a laptop\'s screen and its own pixels allow: under the title when landscape, beside it otherwise', () => {
  const boxOf = (width, height) => {
    const { place, tall, width: w, height: h } = coverPlace(width, height);
    return [place, tall, w, h];
  };
  // As wide as the header, unless that would make it taller than 720
  assert.deepEqual(boxOf(1600, 900), ['wide', false, 1152, 648]);
  assert.deepEqual(boxOf(1600, 1200), ['wide', false, 960, 720]);
  // Never enlarged
  assert.deepEqual(boxOf(960, 540), ['wide', false, 960, 540]);
  assert.deepEqual(boxOf(1600, 1600), ['beside', false, 720, 720]);
  assert.deepEqual(boxOf(1600, 2133), ['beside', false, 540, 720]);
  assert.deepEqual(boxOf(640, 853), ['beside', false, 540, 720]);
  // Taller than a phone's own photo: the only one a phone does not show from edge to edge
  assert.deepEqual(boxOf(1080, 1920), ['beside', true, 405, 720]);
  // The box keeps the photo's shape to the pixel, so nothing is cropped or stretched
  for (const [width, height] of [[1600, 900], [1600, 1067], [1600, 1648], [1200, 1600], [1080, 1920]]) {
    const box = coverPlace(width, height);
    assert.ok(Math.abs(box.width - (box.height * width) / height) <= 0.5, `${width}x${height}`);
  }
  // What the browser is told: the screen's width on a phone, then the box, or its place where the place is smaller
  assert.equal(coverPlace(1600, 900).sizes, '(max-width: 35.99em) 100vw, (min-width: 1200px) 1152px, calc(100vw - 48px)');
  assert.equal(coverPlace(1600, 2133).sizes, '(max-width: 35.99em) 100vw, (max-width: 587px) calc(100vw - 48px), (max-width: 61.99em) 540px, (min-width: 1128px) 540px, calc(50vw - 24px)');
  assert.equal(coverPlace(1600, 1600).sizes, '(max-width: 35.99em) 100vw, (max-width: 695px) calc(100vw - 48px), (max-width: 61.99em) 648px, (min-width: 1200px) 576px, calc(50vw - 24px)');
  assert.ok(coverPlace(1080, 1920).sizes.startsWith('(max-width: 35.99em) calc(80vw - 38px), '));
});

test('a photo clearly narrower than the text keeps its size, one almost as wide fills the column, and one of unknown size takes it', () => {
  assert.equal(photoShapeOf(320, 200), 'small');
  assert.equal(photoShapeOf(600, 400), 'landscape');
  assert.equal(photoShapeOf(null, null), 'landscape');
});

test('the cover of a post without a photo is always the same crop of the mark, and no two beside each other are alike', () => {
  const ids = Array.from({ length: 300 }, (_, index) => `0199a000-0000-7000-8000-${String(index * 7919).padStart(12, '0')}`);
  const own = ids.map((id) => markCrops([id])[0]);
  assert.deepEqual(ids.map((id) => markCrops([id])[0]), own);
  assert.ok(new Set(own).size >= 6, 'the posts of the blog do not all look alike');
  for (let index = 0; index + 3 <= ids.length; index += 1) {
    const crops = markCrops(ids.slice(index, index + 3));
    assert.equal(crops[0], own[index], 'the first keeps its own');
    assert.equal(new Set(crops).size, 3, 'three in a row are three crops');
  }
  assert.equal(markCrops(ids).length, ids.length, 'a list longer than the crops there are still gets one each');
});

test('what follows a post: its topic first, then what shares its other topics and places, then the newest', async () => {
  const { makePost, openDatabase, world } = await import('./support/media-world.mjs');
  const { posts, postTerms, terms } = world.schema;
  const { client, db } = await openDatabase();
  try {
    const [learning, tourism, stories, quindio, choco] = (
      await db.insert(terms).values([{ kind: 'topic' }, { kind: 'topic' }, { kind: 'topic' }, { kind: 'territory', divipolaCode: '63' }, { kind: 'territory', divipolaCode: '27' }]).returning()
    ).map((term) => term.id);
    const names = new Map();
    // `day` is when it was published: a higher one is newer
    const post = async (name, day, termIds, { primary = termIds[0] ?? null, ...change } = {}) => {
      const { id } = await makePost(db);
      if (termIds.length > 0) await db.insert(postTerms).values(termIds.map((termId) => ({ postId: id, termId })));
      const publishedAt = new Date(Date.UTC(2026, 10, day));
      await db.update(posts).set({ slug: name, primaryTopicId: primary, firstPublishedAt: publishedAt, lastPublishedAt: publishedAt, ...change }).where(eq(posts.id, id));
      names.set(id, name);
      return id;
    };
    const read = await post('read', 1, [learning, tourism, quindio]);
    await post('same-topic-older', 2, [learning]);
    await post('same-topic-newer', 3, [learning, choco]);
    await post('shares-a-topic-and-a-place', 4, [tourism, quindio]);
    await post('shares-a-place', 5, [stories, quindio]);
    await post('shares-nothing', 6, [stories, choco]);
    await post('no-topic-at-all', 7, []);
    const after = async (id) => (await db.select({ id: posts.id }).from(posts).where(ne(posts.id, id)).orderBy(...relatedOrder(id))).map((row) => names.get(row.id));
    assert.deepEqual(await after(read), ['same-topic-newer', 'same-topic-older', 'shares-a-topic-and-a-place', 'shares-a-place', 'no-topic-at-all', 'shares-nothing']);
    // One with a place and no topic leads on to its place
    const placed = await post('placed', 0, [quindio], { primary: null });
    assert.deepEqual((await after(placed)).slice(0, 3), ['shares-a-place', 'shares-a-topic-and-a-place', 'read']);
    // A post with no topic has nothing to share: the newest, and no other topicless post is taken for a relative
    const bare = await post('bare', 8, []);
    assert.deepEqual((await after(bare)).slice(0, 3), ['no-topic-at-all', 'shares-nothing', 'shares-a-place']);
  } finally {
    await client.close();
  }
});
