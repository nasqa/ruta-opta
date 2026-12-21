// Sample data for dev, e2e and CI. Idempotent: whatever already exists (found by its natural key: an author's handle, a term's or post's slug)
// is left as it is, so it can run on every start. Sample content is English (the repo's rule); a Spanish demo lives outside the repo and loads
// with --content <file.json>, which has the shape of `sample` below (a key it leaves out falls back to the sample's: the territories are
// reference data, so a demo usually leaves them out).
//
//   DATABASE_URL=postgres://postgres@127.0.0.1:5433/postgres node scripts/seed.mjs [--content demo.json] [--allow-remote]
//
// It writes through the same rules as the publish action: a post is inserted as a draft, gets its revision, and only then is published, with
// its authors, terms and slug history in one transaction.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { v7 as newId } from 'uuid';
import { syncStyles } from './sync-styles.mjs';

// A post's id comes from its slug, so a database seeded twice gives the same post the same id: a build made against one database serves pages
// that stay true against another (what the e2e does). Still a UUIDv7: the library sets the version and variant bits
const stablePostId = (slug) => newId({ msecs: Date.UTC(2026, 0, 1), seq: 0, random: createHash('sha256').update(`post:${slug}`).digest().subarray(0, 16) });

const text = (value) => ({ type: 'text', text: value });
const marked = (value, ...marks) => ({ type: 'text', text: value, marks: marks.map((type) => ({ type })) });
const paragraph = (...content) => ({ type: 'paragraph', content: content.map((part) => (typeof part === 'string' ? text(part) : part)) });
const heading = (value) => ({ type: 'heading', attrs: { level: 2 }, content: [text(value)] });
const quote = (value) => ({ type: 'blockquote', content: [paragraph(value)] });
const bullets = (...items) => ({ type: 'bulletList', content: items.map((item) => ({ type: 'listItem', content: [paragraph(item)] })) });
const doc = (...content) => ({ type: 'doc', content });

const sample = {
  locale: 'es',
  authors: [
    { handle: 'lena-brook', displayName: 'Lena Brook', bio: 'Writes about learning paths and the people who walk them. A fictional author for the sample data.' },
    { handle: 'tomas-vale', displayName: 'Tomás Vale', bio: 'Covers local tourism and community stories. A fictional author for the sample data.' },
  ],
  topics: [
    { slug: 'learning-paths', name: 'Learning paths', description: 'How people find their way from curiosity to a trade.' },
    { slug: 'local-tourism', name: 'Local tourism', description: 'Visitors, hosts and the places between them.' },
    { slug: 'community-stories', name: 'Community stories', description: 'Voices from the territories.' },
  ],
  // DANE DIVIPOLA codes: stable; names and slugs may change
  territories: [
    { code: '27', slug: 'choco', name: 'Chocó' },
    { code: '63', slug: 'quindio', name: 'Quindío' },
    { code: '76', slug: 'valle-del-cauca', name: 'Valle del Cauca' },
  ],
  // authors are in byline order; the first topic is the primary one
  posts: [
    {
      slug: 'first-steps-on-a-learning-path',
      title: 'First steps on a learning path',
      summary: 'Three sample learners describe how their first week on a route looked, and what they would tell the next group.',
      format: 'story',
      publishedAt: '2026-11-03T14:00:00Z',
      authors: ['lena-brook'],
      topics: ['learning-paths'],
      territories: ['quindio'],
      body: doc(
        paragraph('The first week is about finding the ', marked('rhythm', 'bold'), ' of the route, not about finishing it.'),
        heading('What the first week looked like'),
        bullets('Mornings with a mentor, afternoons on the project', 'A short written note at the end of each day', 'One visit to a local workshop'),
        quote('You do not need to know the whole road. You need to know the next bend.'),
        paragraph('The sample learners asked for the same thing at the end: more time with the people who already walk the route.'),
      ),
    },
    {
      slug: 'a-week-of-local-tourism',
      title: 'A week of local tourism',
      summary: 'A sample itinerary through three towns, written by someone who stayed with a host family in each.',
      format: 'guide',
      publishedAt: '2026-11-10T15:30:00Z',
      authors: ['tomas-vale'],
      topics: ['local-tourism'],
      territories: ['valle-del-cauca', 'quindio'],
      body: doc(
        paragraph('Seven days, three towns and one rule: ', marked('stay where the hosts live', 'italic'), '.'),
        heading('Day by day'),
        bullets('Days 1 to 2: arrive, walk the market, meet the host', 'Days 3 to 5: a guided route and a cooking morning', 'Days 6 to 7: a community event and the way home'),
        paragraph('Every sample stop on the route is run by a local family or a small association.'),
      ),
    },
    {
      slug: 'stories-from-the-river',
      title: 'Stories from the river',
      summary: 'A sample community gathers on the riverbank to tell what the water has carried, and what it has taken.',
      format: 'report',
      publishedAt: '2026-11-17T16:00:00Z',
      authors: ['lena-brook'],
      topics: ['community-stories', 'learning-paths'],
      territories: ['choco'],
      body: doc(
        paragraph('Evenings on the riverbank begin with the youngest voices and end with the oldest.'),
        heading('Three voices'),
        paragraph('A boatman, a teacher and a student each tell the same afternoon from a different seat in the canoe.'),
        quote('The river taught us to read before the school did.'),
        paragraph('The gathering was recorded with everyone’s consent and the notes were returned to the community.'),
      ),
    },
    {
      slug: 'building-a-route-together',
      title: 'Building a route together',
      summary: 'Two sample authors compare notes on how a route gets drawn when learners, hosts and mentors all hold the pencil.',
      format: 'opinion',
      publishedAt: '2026-11-24T13:15:00Z',
      authors: ['tomas-vale', 'lena-brook'],
      topics: ['learning-paths', 'local-tourism'],
      territories: ['valle-del-cauca', 'choco', 'quindio'],
      body: doc(
        paragraph('A route is a promise made by many people, and it holds only while all of them keep walking it.'),
        heading('Who holds the pencil'),
        bullets('Learners say where they want to arrive', 'Hosts say what they can offer along the way', 'Mentors say what the road asks of a traveller'),
        paragraph('The sample authors disagree on the order of the steps, and the route is better for it.'),
      ),
    },
  ],
};

const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const contentPath = option('--content');
if (args.includes('--content') && !contentPath) throw new Error('--content needs the path of a JSON file.');
const data = { ...sample, ...(contentPath && JSON.parse(readFileSync(contentPath, 'utf8'))) };

const url = process.env.DATABASE_URL;
if (!url) throw new Error('Set DATABASE_URL to seed.');
// A seed on a real database would put sample posts in front of readers: only a local one, unless it is said out loud
if (!['127.0.0.1', 'localhost', '::1', '[::1]'].includes(new URL(url).hostname) && !args.includes('--allow-remote')) {
  throw new Error('DATABASE_URL is not a local database. Pass --allow-remote only if you mean to seed it.');
}

const unknown = (kind, wanted, known) => wanted.filter((key) => !known.has(key)).map((key) => `${kind} "${key}"`);
const problems = data.posts.flatMap((post) => [
  ...unknown('author', post.authors, new Set(data.authors.map((author) => author.handle))).map((item) => `${post.slug}: ${item}`),
  ...unknown('topic', post.topics, new Set(data.topics.map((topic) => topic.slug))).map((item) => `${post.slug}: ${item}`),
  ...unknown('territory', post.territories, new Set(data.territories.map((territory) => territory.slug))).map((item) => `${post.slug}: ${item}`),
]);
if (problems.length > 0) throw new Error(`The content refers to what it does not define:\n  ${problems.join('\n  ')}`);

const client = new pg.Client({ connectionString: url });
await client.connect();
const created = { authors: 0, terms: 0, posts: 0 };
const one = async (sql, params) => (await client.query(sql, params)).rows[0];

// The id of the row that exists under a natural key, or a new one made by `make`
const authorId = async ({ handle, displayName, bio }) => {
  const found = await one('select id from authors where handle = $1', [handle]);
  if (found) return found.id;
  created.authors += 1;
  return (await one('insert into authors (id, handle, display_name, bio) values ($1, $2, $3, $4) returning id', [newId(), handle, displayName, bio])).id;
};

// A term's slug lives in slug_history (the uniqueness authority): found there, it exists
const termId = async (kind, { slug, name, description = '', code = null }, sortOrder) => {
  const found = await one('select entity_id as id from slug_history where entity_type = $1 and locale = $2 and slug = $3', [kind, data.locale, slug]);
  if (found) return found.id;
  created.terms += 1;
  const id = (await one('insert into terms (id, kind, divipola_code, sort_order) values ($1, $2, $3, $4) returning id', [newId(), kind, code, sortOrder])).id;
  await client.query('insert into term_translations (term_id, locale, name, slug, description) values ($1, $2, $3, $4, $5)', [id, data.locale, name, slug, description]);
  await client.query('insert into slug_history (entity_type, entity_id, locale, slug) values ($1, $2, $3, $4)', [kind, id, data.locale, slug]);
  return id;
};

// Draft first, then its revision, then published: posts_published_complete needs the revision and the first publish date on the row
const createPost = async (post, ids) => {
  if (await one('select 1 from posts where locale = $1 and slug = $2', [data.locale, post.slug])) return;
  created.posts += 1;
  const authorIds = post.authors.map((handle) => ids.authors.get(handle));
  const termIds = [...post.topics.map((slug) => ids.topics.get(slug)), ...post.territories.map((slug) => ids.territories.get(slug))];
  const primaryTopicId = ids.topics.get(post.topics[0]);
  const taxonomy = JSON.stringify({ authorIds, termIds, primaryTopicId });
  const body = JSON.stringify(post.body);
  const postId = stablePostId(post.slug);
  const revisionId = newId();
  await client.query(
    `insert into posts (id, locale, status, format, slug, title, summary, body, draft_taxonomy) values ($1, $2, 'draft', $3, $4, $5, $6, $7::jsonb, $8::jsonb)`,
    [postId, data.locale, post.format, post.slug, post.title, post.summary, body, taxonomy],
  );
  await client.query(
    `insert into post_revisions (id, post_id, kind, title, summary, body, format, taxonomy) values ($1, $2, 'published', $3, $4, $5::jsonb, $6, $7::jsonb)`,
    [revisionId, postId, post.title, post.summary, body, post.format, taxonomy],
  );
  await client.query(
    `update posts set status = 'published', published_revision_id = $2, first_published_at = $3, last_published_at = $3, primary_topic_id = $4 where id = $1`,
    [postId, revisionId, post.publishedAt, primaryTopicId],
  );
  for (const [position, id] of authorIds.entries()) {
    await client.query('insert into post_authors (post_id, author_id, position) values ($1, $2, $3)', [postId, id, position]);
  }
  for (const id of termIds) await client.query('insert into post_terms (post_id, term_id) values ($1, $2)', [postId, id]);
  await client.query(`insert into slug_history (entity_type, entity_id, locale, slug) values ('post', $1, $2, $3)`, [postId, data.locale, post.slug]);
};

try {
  await client.query('begin');
  const ids = { authors: new Map(), topics: new Map(), territories: new Map() };
  for (const author of data.authors) ids.authors.set(author.handle, await authorId(author));
  for (const [index, topic] of data.topics.entries()) ids.topics.set(topic.slug, await termId('topic', topic, index));
  for (const [index, territory] of data.territories.entries()) ids.territories.set(territory.slug, await termId('territory', territory, index));
  for (const post of data.posts) await createPost(post, ids);
  await client.query('commit');
  // The illustration style versions are reference data too: a generation needs its row
  await syncStyles(client);
  console.log(`seeded: ${created.authors} authors, ${created.terms} terms, ${created.posts} posts created (the rest already existed)`);
} catch (error) {
  await client.query('rollback').catch(() => {});
  throw error;
} finally {
  await client.end();
}
