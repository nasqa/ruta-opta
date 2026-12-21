import type { APIRequestContext } from '@playwright/test';
import pg from 'pg';
import { databaseUrl, expect, fixtures, onceOnly, test } from './support';

const { posts, topics, authors, oldAtBuild } = fixtures;

onceOnly();

// One hop, never a chain, and the answer is a 308 (permanent, method kept)
const hop = async (request: APIRequestContext, path: string) => {
  const response = await request.get(path, { maxRedirects: 0 });
  return { status: response.status(), location: response.headers().location };
};

test('an old post slug that was in slug_history at build answers one 308 to the current address', async ({ request }) => {
  expect(await hop(request, `/es/blog/${oldAtBuild.post}`)).toEqual({ status: 308, location: `/es/blog/${posts.cover}` });
  // The address it points to is the page itself, not a second redirect
  expect((await request.get(`/es/blog/${posts.cover}`, { maxRedirects: 0 })).status()).toBe(200);
  // Followed, the request ends on the post
  expect((await request.get(`/es/blog/${oldAtBuild.post}`)).url()).toMatch(new RegExp(`/es/blog/${posts.cover}$`));
});

test('an old topic slug answers one 308 to the current topic, and keeps the page number', async ({ request }) => {
  expect(await hop(request, `/es/blog/tema/${oldAtBuild.topic}`)).toEqual({ status: 308, location: `/es/blog/tema/${topics.learning}` });
  expect(await hop(request, `/es/blog/tema/${oldAtBuild.topic}/pagina/2`)).toEqual({ status: 308, location: `/es/blog/tema/${topics.learning}/pagina/2` });
});

test('a slug renamed after the build is found on its first request and answers the same 308 every time', async ({ request }, testInfo) => {
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    const post = (await client.query(`select id from posts where slug = $1`, [posts.cover])).rows[0] as { id: string };
    const topic = (await client.query(`select entity_id as id from slug_history where entity_type = 'topic' and slug = $1`, [topics.learning])).rows[0] as { id: string };
    const stamp = `${testInfo.project.name}-${testInfo.repeatEachIndex}-${Date.now()}`;
    const oldPost = `renamed-after-build-${stamp}`;
    const oldTopic = `topic-renamed-after-build-${stamp}`;
    await client.query(`insert into slug_history (entity_type, entity_id, locale, slug) values ('post', $1, 'es', $2), ('topic', $3, 'es', $4)`, [post.id, oldPost, topic.id, oldTopic]);

    // Never requested before: the first request reads the table, the second is the cached answer
    for (const attempt of [1, 2]) {
      expect(await hop(request, `/es/blog/${oldPost}`), `post, request ${attempt}`).toEqual({ status: 308, location: `/es/blog/${posts.cover}` });
      expect(await hop(request, `/es/blog/tema/${oldTopic}`), `topic, request ${attempt}`).toEqual({ status: 308, location: `/es/blog/tema/${topics.learning}` });
    }
  } finally {
    await client.end();
  }
});

test('a slug that was never used is a 404, with or without a redirect to be found', async ({ request }) => {
  for (const path of ['/es/blog/never-used', '/es/blog/tema/never-used', '/es/blog/territorio/never-used', `/es/blog/@${authors.quiet}`, '/es/blog/@nobody-here']) {
    expect((await request.get(path, { maxRedirects: 0 })).status(), path).toBe(404);
  }
});

test('an author without a published post has no page, whatever the address', async ({ request }) => {
  expect((await request.get(`/es/blog/@${authors.quiet}`)).status()).toBe(404);
  expect((await request.get(`/es/blog/@${authors.lena}`)).status()).toBe(200);
});

test('page 1 has one address: /pagina/1 is a 308 to the list, an author or a term', async ({ request }) => {
  expect(await hop(request, '/es/blog/pagina/1')).toEqual({ status: 308, location: '/es/blog' });
  expect(await hop(request, `/es/blog/@${authors.lena}/pagina/1`)).toEqual({ status: 308, location: `/es/blog/@${authors.lena}` });
  expect(await hop(request, `/es/blog/tema/${topics.learning}/pagina/1`)).toEqual({ status: 308, location: `/es/blog/tema/${topics.learning}` });
  expect(await hop(request, `/es/blog/territorio/${fixtures.territories.quindio}/pagina/1`)).toEqual({ status: 308, location: `/es/blog/territorio/${fixtures.territories.quindio}` });
});

test('/pagina/1 of an old slug is one hop to the current term, and of a slug that names nothing is a 404', async ({ request }) => {
  expect(await hop(request, `/es/blog/tema/${oldAtBuild.topic}/pagina/1`)).toEqual({ status: 308, location: `/es/blog/tema/${topics.learning}` });
  for (const path of ['/es/blog/tema/never-used/pagina/1', '/es/blog/territorio/never-used/pagina/1', `/es/blog/@${authors.quiet}/pagina/1`, '/es/blog/@nobody-here/pagina/1']) {
    expect((await request.get(path, { maxRedirects: 0 })).status(), path).toBe(404);
  }
});

test('a page past the last, a malformed page number and a page of a post are all 404', async ({ request }) => {
  const missing = [
    '/es/blog/pagina/3',
    '/es/blog/pagina/99',
    '/es/blog/pagina/02',
    '/es/blog/pagina/0',
    '/es/blog/pagina/-1',
    '/es/blog/pagina/1e1',
    '/es/blog/pagina/abc',
    `/es/blog/@${authors.lena}/pagina/3`,
    `/es/blog/@${authors.tomas}/pagina/2`,
    `/es/blog/tema/${topics.learning}/pagina/3`,
    `/es/blog/tema/${topics.tourism}/pagina/2`,
    `/es/blog/territorio/${fixtures.territories.quindio}/pagina/3`,
    `/es/blog/${posts.cover}/pagina/2`,
  ];
  for (const path of missing) expect((await request.get(path, { maxRedirects: 0 })).status(), path).toBe(404);
});
