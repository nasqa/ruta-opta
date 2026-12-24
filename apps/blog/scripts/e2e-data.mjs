// The content the e2e and budget runs read. It extends the seed's sample so every reader route has something to show: more than 12 posts (a
// second page of the index, of one author, of one topic and of one territory), a topic and a territory with fewer than 3 posts (noindex), an
// author without a post (not public), a cover and an OG card, a body with every node and mark the editor can write, a body the validator
// must refuse, and old slugs. All of it is English sample text; every name is made up.
//
// `contentFor` has the shape of `sample` in seed.mjs (seed.mjs --content takes it as a file); `applyExtras` adds what the seed has no
// notion of (media, an OG key, old slugs). The build bakes these pages in, so the build and the tests must read the same data: scripts/test-server.mjs
// seeds, builds and starts in one go.

import { v7 as newId } from 'uuid';

const text = (value) => ({ type: 'text', text: value });
const marked = (value, marks) => ({ type: 'text', text: value, marks });
const paragraph = (...content) => ({ type: 'paragraph', content: content.map((part) => (typeof part === 'string' ? text(part) : part)) });
const doc = (...content) => ({ type: 'doc', content });

// Stands for the object store's public address. It is https because the reader refuses any other image source, and it never resolves (.test is
// reserved): the specs answer it from the browser's side (e2e/support.ts), so no request can leave the machine
export const mediaBase = 'https://media.example.test/';

// The bearer token of the cleanup retry route on the server the e2e starts (test-server.mjs sets it as MEDIA_CLEANUP_TOKEN)
export const cleanupToken = 'e2e-cleanup-token-0123456789abcdefghij';

export const fixtures = {
  authors: { lena: 'lena-brook', tomas: 'tomas-vale', quiet: 'quiet-writer' },
  topics: { learning: 'learning-paths', tourism: 'local-tourism', stories: 'community-stories', quiet: 'quiet-corner' },
  territories: { quindio: 'quindio', choco: 'choco', valle: 'valle-del-cauca' },
  posts: {
    cover: 'stories-from-the-river',
    two: 'building-a-route-together',
    rich: 'a-market-day-in-pictures',
    broken: 'a-body-the-reader-refuses',
    first: 'first-steps-on-a-learning-path',
    oldestFiller: 'field-note-01',
    // An old one, on no list's first page, with a cover as a phone held upright takes it
    upright: 'field-note-02',
  },
  // In slug_history before the build: the 308 is part of the build
  oldAtBuild: { post: 'river-stories-old', topic: 'old-learning-paths' },
  // The old slug of a post and of a topic as a test adds them after the build, in the database the server is already reading
  coverKeys: { avif: 'covers/river-960.avif', webp: 'covers/river-960.webp', jpeg: 'covers/river-960.jpg' },
  ogKey: 'og/stories-from-the-river.jpg',
  bodyImageKey: 'body/market-800x450.jpg',
  filler: 10,
};

const filler = (number) => ({
  slug: `field-note-${String(number).padStart(2, '0')}`,
  title: `Field note ${number}`,
  summary: `Sample note number ${number} from the learning paths, kept short so a list has enough posts to page.`,
  format: 'news',
  publishedAt: `2026-10-${String(number).padStart(2, '0')}T12:00:00Z`,
  authors: [fixtures.authors.lena],
  topics: [fixtures.topics.learning],
  territories: [fixtures.territories.quindio],
  body: doc(paragraph(`Field note ${number}: a sample paragraph about one afternoon on the route.`)),
});

export const contentFor = () => ({
  locale: 'es',
  authors: [
    { handle: fixtures.authors.lena, displayName: 'Lena Brook', bio: 'Writes about learning paths and the people who walk them. A fictional author for the sample data.' },
    { handle: fixtures.authors.tomas, displayName: 'Tomás Vale', bio: 'Covers local tourism and community stories. A fictional author for the sample data.' },
    // No post, so no public page: the visibility rule
    { handle: fixtures.authors.quiet, displayName: 'Quiet Writer', bio: 'Invited, has not published yet.' },
  ],
  topics: [
    { slug: fixtures.topics.learning, name: 'Learning paths', description: 'How people find their way from curiosity to a trade.' },
    { slug: fixtures.topics.tourism, name: 'Local tourism', description: 'Visitors, hosts and the places between them.' },
    { slug: fixtures.topics.stories, name: 'Community stories', description: 'Voices from the territories.' },
    { slug: fixtures.topics.quiet, name: 'Quiet corner', description: 'A topic nobody has written under yet.' },
  ],
  territories: [
    { code: '27', slug: fixtures.territories.choco, name: 'Chocó' },
    { code: '63', slug: fixtures.territories.quindio, name: 'Quindío' },
    { code: '76', slug: fixtures.territories.valle, name: 'Valle del Cauca' },
  ],
  posts: [
    ...Array.from({ length: fixtures.filler }, (_, index) => filler(index + 1)),
    {
      slug: fixtures.posts.first,
      title: 'First steps on a learning path',
      summary: 'Three sample learners describe how their first week on a route looked, and what they would tell the next group.',
      format: 'story',
      publishedAt: '2026-11-03T14:00:00Z',
      authors: [fixtures.authors.lena],
      topics: [fixtures.topics.learning],
      territories: [fixtures.territories.quindio],
      body: doc(paragraph('The first week is about finding the ', marked('rhythm', [{ type: 'bold' }]), ' of the route, not about finishing it.')),
    },
    {
      slug: 'a-week-of-local-tourism',
      title: 'A week of local tourism',
      summary: 'A sample itinerary through three towns, written by someone who stayed with a host family in each.',
      format: 'guide',
      publishedAt: '2026-11-10T15:30:00Z',
      authors: [fixtures.authors.tomas],
      topics: [fixtures.topics.tourism],
      territories: [fixtures.territories.valle, fixtures.territories.quindio],
      body: doc(paragraph('Seven days, three towns and one rule: ', marked('stay where the hosts live', [{ type: 'italic' }]), '.')),
    },
    {
      slug: fixtures.posts.cover,
      title: 'Stories from the river',
      summary: 'A sample community gathers on the riverbank to tell what the water has carried, and what it has taken.',
      format: 'report',
      publishedAt: '2026-11-17T16:00:00Z',
      authors: [fixtures.authors.lena],
      // Primary topic first; the community-stories topic has two posts, so it is a thin page and its chip is not a link
      topics: [fixtures.topics.stories, fixtures.topics.learning],
      territories: [fixtures.territories.choco],
      body: doc(
        paragraph('Evenings on the riverbank begin with the youngest voices and end with the oldest.'),
        { type: 'heading', attrs: { level: 2 }, content: [text('Three voices')] },
        paragraph('A boatman, a teacher and a student each tell the same afternoon from a different seat in the canoe.'),
        { type: 'blockquote', content: [paragraph('The river taught us to read before the school did.')] },
      ),
    },
    {
      slug: fixtures.posts.two,
      title: 'Building a route together',
      summary: 'Two sample authors compare notes on how a route gets drawn when learners, hosts and mentors all hold the pencil.',
      format: 'opinion',
      publishedAt: '2026-11-24T13:15:00Z',
      authors: [fixtures.authors.tomas, fixtures.authors.lena],
      topics: [fixtures.topics.learning, fixtures.topics.tourism],
      territories: [fixtures.territories.valle, fixtures.territories.choco, fixtures.territories.quindio],
      body: doc(paragraph('A route is a promise made by many people, and it holds only while all of them keep walking it.')),
    },
    {
      slug: fixtures.posts.rich,
      title: 'A market day in pictures',
      summary: 'Every node and mark the editor can write, in one sample post.',
      format: 'story',
      publishedAt: '2026-11-26T09:00:00Z',
      authors: [fixtures.authors.tomas],
      topics: [fixtures.topics.tourism],
      territories: [fixtures.territories.valle],
      body: doc(
        paragraph('Read ', marked('the sample guide', [{ type: 'link', attrs: { href: 'https://example.org/guide', target: null, rel: 'noopener noreferrer', class: null } }]), ', write to ', marked('hello@example.org', [{ type: 'link', attrs: { href: 'mailto:hello@example.org', target: null, rel: 'noopener noreferrer', class: null } }]), ' or call ', marked('+57 300 000 0000', [{ type: 'link', attrs: { href: 'tel:+573000000000', target: null, rel: 'noopener noreferrer', class: null } }]), '.'),
        { type: 'heading', attrs: { level: 2 }, content: [text('The stalls')] },
        { type: 'image', attrs: { src: `${mediaBase}${fixtures.bodyImageKey}`, alt: 'A sample market stall with fruit', title: null, width: 800, height: 450 } },
        { type: 'heading', attrs: { level: 3 }, content: [text('What to bring')] },
        { type: 'orderedList', attrs: { start: 1, type: null }, content: [{ type: 'listItem', content: [paragraph('Small bills')] }, { type: 'listItem', content: [paragraph('A bag')] }] },
        { type: 'bulletList', content: [{ type: 'listItem', content: [paragraph(marked('Patience', [{ type: 'bold' }, { type: 'italic' }]))] }] },
        { type: 'horizontalRule' },
        paragraph('Line one', { type: 'hardBreak' }, text('line two')),
      ),
    },
    {
      slug: fixtures.posts.broken,
      title: 'A body the reader refuses',
      summary: 'Its stored body holds a link the reader never follows and a node the schema does not know.',
      format: 'news',
      publishedAt: '2026-11-27T09:00:00Z',
      authors: [fixtures.authors.tomas],
      topics: [fixtures.topics.stories],
      territories: [fixtures.territories.valle],
      body: doc(
        paragraph(marked('click me', [{ type: 'link', attrs: { href: 'javascript:alert(1)', target: null, rel: null, class: null } }])),
        { type: 'iframe', attrs: { src: 'https://example.org/embed' } },
      ),
    },
  ],
});

const media = (key, width, format, height = Math.round((width * 9) / 16)) => ({ key, width, height, format, bytes: 1000 });

// What the seed has no notion of: the cover and the OG card of one post, an upright cover on another, and old slugs (a post's and a topic's) that
// answer a 308 once built
export const coverAlt = 'A sample canoe on a river at dusk';
export const uprightAlt = 'A sample doorway at dawn';

export const applyExtras = async (client) => {
  const one = async (sql, params) => (await client.query(sql, params)).rows[0];
  const post = await one(`select id from posts where slug = $1`, [fixtures.posts.cover]);
  const asset = await one(
    `insert into media_assets (id, kind, status, variants, width, height, alt) values ($1, 'upload', 'ready', $2::jsonb, 960, 540, $3) returning id`,
    [
      newId(),
      JSON.stringify([
        media(fixtures.coverKeys.avif, 960, 'avif'),
        media(fixtures.coverKeys.webp, 960, 'webp'),
        media(fixtures.coverKeys.jpeg, 960, 'jpeg'),
        media('covers/river-480.avif', 480, 'avif'),
        media('covers/river-480.webp', 480, 'webp'),
        media('covers/river-480.jpg', 480, 'jpeg'),
      ]),
      coverAlt,
    ],
  );
  await client.query(`update post_revisions set cover_media_id = $1, cover_alt = $2 where post_id = $3 and kind = 'published'`, [asset.id, coverAlt, post.id]);
  await client.query(`update posts set og_image_key = $1 where id = $2`, [fixtures.ogKey, post.id]);
  // 3:4, in the sizes e2e/support.ts reads from the key
  const upright = await one(
    `insert into media_assets (id, kind, status, variants, width, height, alt) values ($1, 'upload', 'ready', $2::jsonb, 960, 1280, $3) returning id`,
    [newId(), JSON.stringify([480, 960].flatMap((width) => ['webp', 'jpg'].map((format) => media(`covers/door-${width}x${(width * 4) / 3}.${format}`, width, format === 'jpg' ? 'jpeg' : format, (width * 4) / 3)))), uprightAlt],
  );
  await client.query(`update post_revisions set cover_media_id = $1, cover_alt = $2 where kind = 'published' and post_id = (select id from posts where slug = $3)`, [upright.id, uprightAlt, fixtures.posts.upright]);
  const topic = await one(`select entity_id as id from slug_history where entity_type = 'topic' and slug = $1`, [fixtures.topics.learning]);
  await client.query(`insert into slug_history (entity_type, entity_id, locale, slug) values ('post', $1, 'es', $2), ('topic', $3, 'es', $4)`, [
    post.id,
    fixtures.oldAtBuild.post,
    topic.id,
    fixtures.oldAtBuild.topic,
  ]);
};
