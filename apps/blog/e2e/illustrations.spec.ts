import { randomUUID } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import es from '../messages/es.json';
import { address, expect, grantRole, signIn, standInDir, test, wcagViolations, withDb } from './support';

// The editor's illustrations on the stand-ins: the art director and the image provider draw from the post's title and summary, the storage
// is the stand-in's folder. Desktop and phone run at once against one database, so each project has people and a post of its own, and the tests
// of a project run in order because they share the post. The colour schemes are the spec's own, so the dark pair does not run it
test.describe.configure({ mode: 'serial' });

const copy = es.Illustrations;
const pageOf = (postId: string) => `/es/blog/escritorio/${postId}/ilustraciones`;
const storageFile = (key: string) => join(standInDir, 'storage', key);
const userIdOf = (email: string) => withDb(async (db) => (await db.query<{ id: string }>('select id from users where email = $1', [email])).rows[0]?.id);

// One draft per project, started by the project's writer: created the first time a test needs it, read again by the rest
const postIds = new Map<string, string>();
const draftOf = async (project: string, writer: string) => {
  const known = postIds.get(project);
  if (known) return known;
  grantRole(writer, 'contributor');
  const userId = await userIdOf(writer);
  const id = randomUUID();
  await withDb((db) =>
    db.query(`insert into posts (id, title, summary, created_by_id) values ($1, 'A path through the coffee hills', 'How a family learns the route by walking it together.', $2)`, [id, userId]),
  );
  postIds.set(project, id);

  return id;
};

const proposals = (page: Page) => page.getByRole('img', { name: /^Propuesta \d$/ });
const region = (page: Page, purpose: 'cover' | 'section') => page.getByRole('region', { name: copy.purposes[purpose].title });
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

// Every picture of the list has been decoded, so a blank frame cannot pass for a proposal
const allDrawn = (page: Page) =>
  expect
    .poll(() => proposals(page).evaluateAll((images) => images.length > 0 && images.every((image) => image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0)))
    .toBe(true);

test('a writer asks for three cover proposals and sees each one drawn', async ({ page }, info) => {
  const writer = address(info, 'drawer');
  const postId = await draftOf(info.project.name, writer);
  await signIn(page, writer);
  const response = await page.goto(pageOf(postId));
  expect(response?.status()).toBe(200);
  await expect(page.getByRole('heading', { level: 1, name: copy.pageTitle })).toBeVisible();
  await expect(page.getByRole('main').getByText(copy.usage.replace('{used}', '0').replace('{cap}', '12'))).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  await expect(region(page, 'cover').getByText(copy.purposes.cover.empty)).toBeVisible();

  await region(page, 'cover').getByRole('button', { name: copy.purposes.cover.request }).click();
  await expect(proposals(page)).toHaveCount(3, { timeout: 30_000 });
  await expect(page.getByRole('status').filter({ hasText: copy.notices.requested })).toBeVisible();
  await expect(page.getByRole('heading', { level: 4, name: copy.batch.replace('{number}', '1') })).toBeVisible();
  await allDrawn(page);
  expect(await noOverflow(page)).toBe(true);

  // A private picture: the session decides, the answer is never stored and nothing is guessable from outside
  const source = (await proposals(page).first().getAttribute('src')) ?? '';
  expect(source).toMatch(new RegExp(`^/es/blog/desk/${postId}/illustrations/preview/[0-9a-f-]+\\.webp$`));
  const picture = await page.request.get(source);
  expect(picture.status()).toBe(200);
  expect(picture.headers()).toMatchObject({ 'content-type': 'image/webp', 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' });
  const rows = await withDb((db) => db.query(`select status, provider, chosen, cost_credits from generations where post_id = $1`, [postId]));
  expect(rows.rows).toEqual(Array(3).fill({ status: 'succeeded', provider: 'stand-in', chosen: false, cost_credits: 0 }));
  // The masters are in the private prefix, and nothing is public yet: no media row of the post has a variant, so none has an address
  const masters = readdirSync(storageFile(`uploads/illustrations/${postId}`));
  expect(masters).toHaveLength(3);
  const unpublished = await withDb((db) => db.query(`select m.status, m.variants from media_assets m where m.post_id = $1`, [postId]));
  expect(unpublished.rows).toEqual(Array(3).fill({ status: 'processing', variants: [] }));

  await region(page, 'cover').getByRole('button', { name: copy.purposes.cover.more }).click();
  await expect(proposals(page)).toHaveCount(6, { timeout: 30_000 });
  await expect(page.getByRole('heading', { level: 4, name: copy.batch.replace('{number}', '2') })).toBeVisible();
  await allDrawn(page);
  // The second batch brought other subjects
  const subjects = await page.locator('figcaption').allInnerTexts();
  expect(new Set(subjects).size).toBe(6);
});

test('choosing a proposal with a description sets the cover, makes its public sizes and removes the private master', async ({ page }, info) => {
  const writer = address(info, 'drawer');
  const postId = await draftOf(info.project.name, writer);
  await signIn(page, writer);
  await page.goto(pageOf(postId));
  await expect(proposals(page)).toHaveCount(6);

  const card = page.getByRole('listitem').filter({ has: page.getByRole('img', { name: 'Propuesta 2' }) }).first();
  await card.getByRole('textbox', { name: copy.alt.label }).fill('Colinas de papel en capas, con una finca al fondo');
  await card.getByRole('button', { name: copy.actions.choose }).click();
  await expect(page.getByRole('status').filter({ hasText: copy.notices.chosen })).toBeVisible();
  const chosen = page.getByRole('listitem').filter({ hasText: copy.candidate.chosen });
  await expect(chosen).toHaveCount(1);
  await expect(chosen.getByText(copy.candidate.unreviewed)).toBeVisible();
  // A writer cannot review: the button is an editor's, and the text says why a change comes back to the editor
  await expect(chosen.getByRole('button', { name: copy.actions.review })).toHaveCount(0);
  await expect(chosen.getByText(copy.alt.reviewAgain)).toBeVisible();
  await expect(chosen.getByRole('textbox', { name: copy.alt.label })).toHaveValue('Colinas de papel en capas, con una finca al fondo');

  const stored = await withDb(async (db) => {
    const post = await db.query(`select p.cover_media_id, m.status, m.original_key, m.variants, m.alt, m.kind from posts p join media_assets m on m.id = p.cover_media_id where p.id = $1`, [postId]);
    const generation = await db.query(`select chosen, reviewed_at, reviewed_by_id, draft_alt from generations where post_id = $1 and chosen`, [postId]);
    return { post: post.rows[0], generation: generation.rows };
  });
  // The description is a draft on the generation: the media row, which an editor's publish copies into the revision a page reads, stays empty until an editor reviews it
  expect(stored.post).toMatchObject({ kind: 'illustration', status: 'ready', original_key: null, alt: '' });
  expect(stored.generation).toEqual([{ chosen: true, reviewed_at: null, reviewed_by_id: null, draft_alt: 'Colinas de papel en capas, con una finca al fondo' }]);
  const keys = (stored.post.variants as { key: string; format: string }[]).map((variant) => variant.key);
  expect(keys).toHaveLength(2);
  for (const key of keys) {
    expect(key).toMatch(/^media\/illustrations\/[0-9a-f-]+\/\d+\.webp$/);
    expect(existsSync(storageFile(key))).toBe(true);
  }
  // The private master is gone and the other five candidates are still private
  expect(readdirSync(storageFile(`uploads/illustrations/${postId}`))).toHaveLength(5);
  // The public address answers with the sized picture and a year-long, immutable cache
  const publicPicture = await page.request.get(`/blog-static/standin-media/${keys[0]}`);
  expect(publicPicture.status()).toBe(200);
  expect(publicPicture.headers()).toMatchObject({ 'content-type': 'image/webp', 'cache-control': 'public, max-age=31536000, immutable' });
  // A candidate that was not chosen has no public address
  const [anotherMaster] = readdirSync(storageFile(`uploads/illustrations/${postId}`));
  expect((await page.request.get(`/blog-static/standin-media/uploads/illustrations/${postId}/${anotherMaster}`)).status()).toBe(404);
});

test('an editor reviews the chosen picture, and a later change by the writer takes the review away', async ({ page }, info) => {
  const writer = address(info, 'drawer');
  const editor = address(info, 'reviewer');
  const postId = await draftOf(info.project.name, writer);
  grantRole(editor, 'editor');
  await signIn(page, editor);
  await page.goto(pageOf(postId));
  const chosen = page.getByRole('listitem').filter({ hasText: copy.candidate.chosen });
  await expect(chosen).toHaveCount(1);
  await expect(chosen.getByRole('textbox', { name: copy.alt.label })).toHaveValue('Colinas de papel en capas, con una finca al fondo');

  // Someone rewords the description while the editor is reading it: the review is refused, nothing is approved, and the page shows the new text
  const reworded = 'Colinas de papel en capas, con una finca y un camino';
  await withDb((db) => db.query(`update generations set draft_alt = $2 where post_id = $1 and chosen`, [postId, reworded]));
  await chosen.getByRole('button', { name: copy.actions.review }).click();
  await expect(page.getByRole('alert').filter({ hasText: copy.errors.changed })).toBeVisible();
  await expect(chosen.getByRole('textbox', { name: copy.alt.label })).toHaveValue(reworded);
  const refused = await withDb((db) => db.query(`select g.reviewed_at, m.alt from generations g join media_assets m on m.id = g.media_asset_id where g.post_id = $1 and g.chosen`, [postId]));
  expect(refused.rows).toEqual([{ reviewed_at: null, alt: '' }]);

  // An empty description is never approved, whatever is stored
  await chosen.getByRole('textbox', { name: copy.alt.label }).fill('');
  await chosen.getByRole('button', { name: copy.actions.review }).click();
  await expect(page.getByRole('alert').filter({ hasText: copy.errors.altRequired })).toBeVisible();

  // Shown the new text, the editor approves it
  await chosen.getByRole('textbox', { name: copy.alt.label }).fill(reworded);
  await chosen.getByRole('button', { name: copy.actions.review }).click();
  await expect(page.getByRole('status').filter({ hasText: copy.notices.reviewed })).toBeVisible();
  await expect(chosen.getByText(copy.candidate.reviewed, { exact: true })).toBeVisible();
  await expect(chosen.getByRole('button', { name: copy.actions.review })).toHaveCount(0);
  const editorId = await userIdOf(editor);
  const reviewed = await withDb((db) => db.query(`select g.reviewed_by_id, g.reviewed_at, m.alt from generations g join media_assets m on m.id = g.media_asset_id where g.post_id = $1 and g.chosen`, [postId]));
  // The approval is what makes the description public
  expect(reviewed.rows).toEqual([{ reviewed_by_id: editorId, reviewed_at: expect.any(Date), alt: reworded }]);

  // The writer rewords the description: what is published is not what the editor read, so the review goes
  await page.context().clearCookies();
  await signIn(page, writer);
  await page.goto(pageOf(postId));
  const mine = page.getByRole('listitem').filter({ hasText: copy.candidate.chosen });
  await expect(mine.getByText(copy.candidate.reviewed, { exact: true })).toBeVisible();
  await mine.getByRole('textbox', { name: copy.alt.label }).fill('Otra descripción que nadie ha leído');
  await mine.getByRole('button', { name: copy.actions.save }).click();
  await expect(page.getByRole('status').filter({ hasText: copy.notices.chosen })).toBeVisible();
  await expect(mine.getByText(copy.candidate.unreviewed)).toBeVisible();
  const afterChange = await withDb((db) =>
    db.query(`select g.reviewed_by_id, g.reviewed_at, g.draft_alt, m.alt from generations g join media_assets m on m.id = g.media_asset_id where g.post_id = $1 and g.chosen`, [postId]),
  );
  // The new words are a draft; the text an editor approved is still the one the public sees
  expect(afterChange.rows).toEqual([
    { reviewed_by_id: null, reviewed_at: null, draft_alt: 'Otra descripción que nadie ha leído', alt: reworded },
  ]);
});

test('a writer with no part in the post gets the not-found page and a 404 for every picture, and a signed-out visitor is sent to sign in', async ({ page, request }, info) => {
  const postId = await draftOf(info.project.name, address(info, 'drawer'));
  const [generation] = (await withDb((db) => db.query<{ id: string }>(`select id from generations where post_id = $1 limit 1`, [postId]))).rows;
  const preview = `/es/blog/desk/${postId}/illustrations/preview/${generation.id}.webp`;

  // Nobody is signed in: the page asks for the sign-in and the picture says it needs a session
  await page.goto(pageOf(postId));
  await page.waitForURL(/\/es\/blog\/entrar\?next=/);
  expect((await request.get(preview)).status()).toBe(401);

  const outsider = address(info, 'outsider');
  grantRole(outsider, 'contributor');
  await signIn(page, outsider);
  // The page streams behind a Suspense boundary (it reads the session), so the not-found screen comes after a 200, as on the team page
  await page.goto(pageOf(postId));
  await expect(page.getByRole('heading', { level: 1, name: es.NotFound.title })).toBeVisible();
  await expect(page.getByRole('main').getByText(copy.pageTitle)).toHaveCount(0);
  const refused = await page.request.get(preview);
  expect(refused.status()).toBe(404);
  expect(refused.headers()['cache-control']).toBe('private, no-store');
  expect((await page.request.get(`/es/blog/desk/${postId}/illustrations/preview/not-an-id.webp`)).status()).toBe(404);
  // The same post's pictures under another post's address are not found either
  expect((await page.request.get(`/es/blog/desk/${randomUUID()}/illustrations/preview/${generation.id}.webp`)).status()).toBe(404);
});

test('the panel fits the phone and has no accessibility violation in either colour scheme', async ({ page }, info) => {
  const writer = address(info, 'drawer');
  const postId = await draftOf(info.project.name, writer);
  await signIn(page, writer);
  await page.goto(pageOf(postId));
  await expect(proposals(page)).toHaveCount(6);
  await allDrawn(page);
  expect(await noOverflow(page)).toBe(true);
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
    // The buttons fade between schemes: axe reads the colours of the moment, so it waits for the fade to end
    await page.evaluate(() => Promise.all(document.getAnimations().filter((animation) => animation.timeline === document.timeline && animation.effect?.getComputedTiming().iterations !== Infinity).map((animation) => animation.finished)));
    expect(await wcagViolations(page)).toEqual([]);
  }
  // A section proposal is the other purpose: its own batch, its own aspect
  await page.emulateMedia({ colorScheme: 'light' });
  await region(page, 'section').getByRole('button', { name: copy.purposes.section.request }).click();
  await expect(proposals(page)).toHaveCount(9, { timeout: 30_000 });
  await expect(region(page, 'section').getByRole('img', { name: /^Propuesta \d$/ })).toHaveCount(3);
  expect(await noOverflow(page)).toBe(true);
});
