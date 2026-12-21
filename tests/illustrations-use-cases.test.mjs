import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import { build, makeAuthor, makePost, makeUser, memoryStorage, modules, openDatabase, recordingDirector, recordingProvider, resetGenerations } from './support/illustrations-world.mjs';

const { schema, types } = modules;
const { IllustrationError, ProviderError, ProviderUnavailableError } = types;
let database;
let contributor;
let editor;
let post;

before(async () => {
  database = await openDatabase();
  contributor = await makeUser(database.db, 'contributor');
  editor = await makeUser(database.db, 'editor');
});
after(() => database.client.close());
beforeEach(async () => {
  await resetGenerations(database.db);
  post = await makePost(database.db, { createdBy: contributor });
});

const db = () => database.db;
const codeOf = (promise) => promise.then(() => 'resolved', (error) => (error instanceof IllustrationError ? error.code : error));
const rows = () => db().select().from(schema.generations);

test('a request makes exactly three candidates, each stored as a private metadata-free webp and a media asset of kind illustration', async () => {
  const { service, storage } = build({ db: db(), provider: recordingProvider({ id: 'stand-in' }) });
  const candidates = await service.request(contributor, { postId: post.id, purpose: 'cover' });
  assert.equal(candidates.length, 3);
  assert.deepEqual(candidates.map((c) => [c.status, c.position, c.chosen, c.reviewed, c.hasImage, c.publicUrl]), [0, 1, 2].map((position) => ['succeeded', position, false, false, true, null]));
  assert.equal(new Set(candidates.map((c) => c.batch)).size, 1);
  assert.equal(new Set(candidates.map((c) => c.concept.subject)).size, 3);

  const generations = await rows();
  assert.equal(generations.length, 3);
  for (const row of generations) {
    assert.deepEqual([row.provider, row.model, row.purpose, row.status, row.costCredits, row.chosen, row.reviewedAt, row.postId, row.requestedById], ['stand-in', 'fake-model', 'cover', 'succeeded', 7, false, null, post.id, contributor.userId]);
    assert.match(row.prompt, /LAYERED HAND-CUT PAPER RELIEF/);
    assert.ok(row.styleVersionId);
  }
  const styleRows = await db().select().from(schema.styleVersions);
  assert.deepEqual(new Set(generations.map((row) => row.styleVersionId)), new Set(styleRows.map((row) => row.id)));

  const media = await db().select().from(schema.mediaAssets);
  assert.equal(media.length, 3);
  assert.equal(storage.objects.size, 3);
  for (const asset of media) {
    assert.deepEqual([asset.kind, asset.status, asset.variants, asset.postId, asset.ownerUserId], ['illustration', 'processing', [], post.id, contributor.userId]);
    assert.match(asset.originalKey, new RegExp(`^uploads/illustrations/${post.id}/`), 'candidates are under the private prefix');
    const stored = storage.objects.get(asset.originalKey);
    assert.deepEqual([stored.contentType, stored.cacheControl], ['image/webp', 'private, no-store']);
    const meta = await sharp(Buffer.from(stored.body)).metadata();
    assert.deepEqual([meta.format, Boolean(meta.exif), Boolean(meta.icc), Boolean(meta.xmp)], ['webp', false, false, false]);
  }
});

test('metadata a provider embeds does not survive the re-encode', async () => {
  const tagged = await sharp({ create: { width: 64, height: 36, channels: 3, background: '#486743' } })
    .withExif({ IFD0: { Copyright: 'someone', Artist: 'GPS and name here' } })
    .withIccProfile('srgb')
    .jpeg()
    .toBuffer();
  assert.ok((await sharp(tagged).metadata()).exif, 'the fixture carries EXIF');
  const provider = { id: 'stand-in', render: async () => ({ bytes: tagged, mime: 'image/jpeg', model: 'm', costCredits: 1 }) };
  const { service, storage } = build({ db: db(), provider });
  await service.request(contributor, { postId: post.id, purpose: 'cover' });
  for (const { body } of storage.objects.values()) {
    const meta = await sharp(Buffer.from(body)).metadata();
    assert.deepEqual([meta.format, Boolean(meta.exif), Boolean(meta.icc)], ['webp', false, false]);
    assert.ok(!Buffer.from(body).includes('GPS and name here'));
  }
});

test('only the title and the summary reach the art director, and no word of the body reaches a concept, a prompt, a provider or a row', async () => {
  const body = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'BODY-SENTINEL-ZQ9 Camila Rojas, 8 years old, lives at Calle 12 #3-45' }] }] };
  const withBody = await makePost(db(), { createdBy: contributor, title: 'TITLE-NAME Doña Lucrecia', summary: 'SUMMARY-SENTINEL about a farm', body });
  const provider = recordingProvider();
  const { service, artDirector } = build({ db: db(), provider });
  await service.request(contributor, { postId: withBody.id, purpose: 'cover' });

  assert.deepEqual(artDirector.briefs.map((brief) => Object.keys(brief).sort()), [['purpose', 'round', 'summary', 'title']]);
  assert.deepEqual(artDirector.briefs[0], { title: 'TITLE-NAME Doña Lucrecia', summary: 'SUMMARY-SENTINEL about a farm', purpose: 'cover', round: 0 });
  const everything = JSON.stringify([provider.requests, await rows(), await db().select().from(schema.mediaAssets)]).toLowerCase();
  for (const word of ['body-sentinel', 'camila', 'rojas', 'calle 12', 'title-name', 'lucrecia', 'summary-sentinel']) assert.ok(!everything.includes(word), word);
});

test('an art director that does not return exactly three distinct, clean concepts is refused before anything is reserved or rendered', async () => {
  const good = await modules.standInDirector.createStandInArtDirector(modules.styles.activeStyle.preset).propose({ title: 't', summary: 's', purpose: 'cover', round: 0 });
  const attempt = async (concepts) => {
    await db().delete(schema.actionLimits);
    const provider = recordingProvider();
    const { service } = build({ db: db(), provider, artDirector: { id: 'fake', propose: async () => concepts } });
    const code = await codeOf(service.request(contributor, { postId: post.id, purpose: 'cover' }));
    if (code === 'bad-concepts') assert.deepEqual([provider.requests.length, (await rows()).length], [0, 0]);
    return code;
  };
  assert.equal(await attempt(good.slice(0, 2)), 'bad-concepts');
  assert.equal(await attempt([...good, good[0]]), 'bad-concepts');
  assert.equal(await attempt([good[0], good[0], good[1]]), 'bad-concepts');
  assert.equal(await attempt([good[0], good[1], { ...good[2], metaphor: '' }]), 'bad-concepts');
  assert.equal(await attempt([good[0], good[1], { ...good[2], extra: 'field' }]), 'bad-concepts');
  assert.equal(await attempt([good[0], good[1], { ...good[2], subject: 'a child at the market' }]), 'bad-concepts');
  assert.equal(await attempt([good[0], good[1], { ...good[2], subject: 'wax palms in the style of Matisse' }]), 'bad-concepts');
  assert.equal(await attempt(good), 'resolved');
});

test('"generate more" brings other ideas: the round counts the batches before it', async () => {
  const { service, artDirector } = build({ db: db() });
  const first = await service.request(contributor, { postId: post.id, purpose: 'cover' });
  const more = await service.request(contributor, { postId: post.id, purpose: 'cover' });
  assert.deepEqual(artDirector.briefs.map((brief) => brief.round), [0, 1]);
  assert.equal(new Set([...first, ...more].map((c) => c.concept.subject)).size, 6);
  assert.notEqual(first[0].batch, more[0].batch);
  assert.equal((await service.candidates(contributor, post.id)).length, 6);
  const sections = await service.request(contributor, { postId: post.id, purpose: 'section' });
  assert.deepEqual([artDirector.briefs[2].round, sections[0].purpose], [0, 'section']);
});

test('a deferral from the provider marks the rows deferred, keeps a stand-in picture and can never be chosen', async () => {
  const provider = recordingProvider({ id: 'elevenlabs', fail: new ProviderUnavailableError('paid_plan_required') });
  const { service, storage } = build({ db: db(), provider });
  const candidates = await service.request(contributor, { postId: post.id, purpose: 'cover' });
  assert.deepEqual(candidates.map((c) => [c.status, c.error, c.hasImage]), Array(3).fill(['deferred', 'paid_plan_required', true]));
  const stored = await rows();
  assert.deepEqual(new Set(stored.map((row) => `${row.provider}:${row.status}:${row.model}`)), new Set(['elevenlabs:deferred:gpt-image-2.5-sunburst']));
  assert.equal(storage.objects.size, 3);
  assert.equal(await codeOf(service.choose(contributor, { postId: post.id, generationId: candidates[0].id })), 'not-choosable');
  assert.equal((await service.usage(contributor)).author.used, 0, 'a deferral spends nothing');
});

test('a provider failure marks the row failed with a short code and stores nothing', async () => {
  const { service, storage } = build({ db: db(), provider: recordingProvider({ fail: new ProviderError('moderated', 'the prompt text that must not be stored') }) });
  const candidates = await service.request(contributor, { postId: post.id, purpose: 'cover' });
  assert.deepEqual(candidates.map((c) => [c.status, c.error, c.hasImage]), Array(3).fill(['failed', 'moderated', false]));
  assert.equal(storage.objects.size, 0);
  assert.ok(!JSON.stringify(await rows()).includes('must not be stored'));
  const { service: broken } = build({ db: db(), provider: { id: 'stand-in', render: async () => ({ bytes: new Uint8Array([1, 2, 3]), mime: 'image/png', model: 'm', costCredits: 0 }) } });
  assert.deepEqual((await broken.request(contributor, { postId: post.id, purpose: 'cover' })).map((c) => [c.status, c.error]), Array(3).fill(['failed', 'rejected']));
});

test('choosing an image makes its public sizes, removes the private master, sets the cover and lets the other cover go', async () => {
  const { service, storage } = build({ db: db() });
  const [first, second] = await service.request(contributor, { postId: post.id, purpose: 'cover' });
  const privateKey = (await db().select().from(schema.mediaAssets).where(eq(schema.mediaAssets.id, (await rows()).find((row) => row.id === first.id).mediaAssetId)))[0].originalKey;

  const chosen = await service.choose(contributor, { postId: post.id, generationId: first.id, alt: '  Hills of layered paper  ' });
  assert.deepEqual([chosen.chosen, chosen.alt, chosen.reviewed], [true, 'Hills of layered paper', false]);
  assert.match(chosen.publicUrl, /^https:\/\/media\.example\.test\/media\/illustrations\/[\w-]+\/64\.webp$/);
  assert.ok(!storage.objects.has(privateKey), 'the private master is gone');
  const media = (await db().select().from(schema.mediaAssets)).find((asset) => asset.alt === 'Hills of layered paper');
  assert.deepEqual([media.status, media.originalKey, media.variants.map((v) => [v.width, v.format])], ['ready', null, [[64, 'webp']]]);
  for (const variant of media.variants) assert.equal(storage.objects.get(variant.key).cacheControl, 'public, max-age=31536000, immutable');
  assert.equal((await db().select().from(schema.posts).where(eq(schema.posts.id, post.id)))[0].coverMediaId, media.id);

  await service.choose(contributor, { postId: post.id, generationId: second.id });
  const after = await service.candidates(contributor, post.id);
  assert.deepEqual(after.filter((c) => c.chosen).map((c) => c.id), [second.id]);
  assert.notEqual((await db().select().from(schema.posts).where(eq(schema.posts.id, post.id)))[0].coverMediaId, media.id);
  // The same one twice changes nothing
  await service.choose(contributor, { postId: post.id, generationId: second.id });
  assert.equal((await service.candidates(contributor, post.id)).filter((c) => c.chosen).length, 1);
});

test('a section illustration is chosen without touching the cover, and a post can have several', async () => {
  const { service } = build({ db: db() });
  const [cover] = await service.request(contributor, { postId: post.id, purpose: 'cover' });
  const sections = await service.request(contributor, { postId: post.id, purpose: 'section' });
  await service.choose(contributor, { postId: post.id, generationId: cover.id });
  await service.choose(contributor, { postId: post.id, generationId: sections[0].id });
  await service.choose(contributor, { postId: post.id, generationId: sections[1].id });
  const candidates = await service.candidates(contributor, post.id);
  assert.deepEqual(candidates.filter((c) => c.chosen).map((c) => [c.purpose, c.id]).sort(), [['cover', cover.id], ['section', sections[0].id], ['section', sections[1].id]].sort());
});

test('only an editor or an admin reviews, only a chosen image with a description, and a new choice needs a new review', async () => {
  const { service } = build({ db: db() });
  const [first, second] = await service.request(contributor, { postId: post.id, purpose: 'cover' });
  const { checkReview } = modules.useCases;
  assert.deepEqual(await checkReview(db(), post.id), { ok: true, unreviewed: [] });

  await service.choose(contributor, { postId: post.id, generationId: first.id });
  assert.deepEqual(await checkReview(db(), post.id), { ok: false, unreviewed: [first.id] });
  assert.equal(await codeOf(service.review(contributor, { postId: post.id, generationId: first.id, alt: 'x' })), 'forbidden');
  assert.equal(await codeOf(service.review(editor, { postId: post.id, generationId: first.id })), 'alt-required');
  assert.equal(await codeOf(service.review(editor, { postId: post.id, generationId: second.id, alt: 'not chosen' })), 'not-choosable');

  const reviewed = await service.review(editor, { postId: post.id, generationId: first.id, alt: 'Layered paper hills at dawn' });
  assert.deepEqual([reviewed.reviewed, reviewed.alt], [true, 'Layered paper hills at dawn']);
  const [row] = (await rows()).filter((r) => r.id === first.id);
  assert.deepEqual([row.reviewedById, row.reviewedAt instanceof Date], [editor.userId, true]);
  assert.deepEqual(await checkReview(db(), post.id), { ok: true, unreviewed: [] });

  await service.choose(contributor, { postId: post.id, generationId: second.id });
  assert.deepEqual(await checkReview(db(), post.id), { ok: false, unreviewed: [second.id] });
  // Going back to an image an editor already reviewed is a new choice by a contributor: it needs a new review
  await service.choose(contributor, { postId: post.id, generationId: first.id });
  assert.deepEqual(await checkReview(db(), post.id), { ok: false, unreviewed: [first.id] });
  assert.deepEqual((await rows()).filter((r) => r.chosen).map((r) => [r.reviewedAt, r.reviewedById]), [[null, null]]);
});

test('an alt text changed after the review clears the review: a contributor cannot publish words an editor has not read', async () => {
  const { service } = build({ db: db() });
  const { checkReview } = modules.useCases;
  const [first] = await service.request(contributor, { postId: post.id, purpose: 'cover' });
  await service.choose(contributor, { postId: post.id, generationId: first.id, alt: 'Layered paper hills at dawn' });
  await service.review(editor, { postId: post.id, generationId: first.id });
  assert.deepEqual(await checkReview(db(), post.id), { ok: true, unreviewed: [] });

  const changed = await service.choose(contributor, { postId: post.id, generationId: first.id, alt: 'Something an editor never read' });
  assert.deepEqual([changed.alt, changed.reviewed], ['Something an editor never read', false]);
  assert.deepEqual(await checkReview(db(), post.id), { ok: false, unreviewed: [first.id] });
  const [row] = await rows();
  assert.deepEqual([row.reviewedAt, row.reviewedById], [null, null]);

  // Choosing it again with no change at all is still a choice: the review is not kept either
  await service.review(editor, { postId: post.id, generationId: first.id });
  assert.equal((await checkReview(db(), post.id)).ok, true);
  await service.choose(contributor, { postId: post.id, generationId: first.id });
  assert.deepEqual(await checkReview(db(), post.id), { ok: false, unreviewed: [first.id] });
});

test('a change by an editor counts as their review, but only with an alt text to review', async () => {
  const { service } = build({ db: db() });
  const { checkReview } = modules.useCases;
  const [first, second] = await service.request(contributor, { postId: post.id, purpose: 'cover' });
  const byEditor = await service.choose(editor, { postId: post.id, generationId: first.id, alt: 'Hills in layers of paper' });
  assert.equal(byEditor.reviewed, true);
  assert.deepEqual((await rows()).filter((r) => r.id === first.id).map((r) => r.reviewedById), [editor.userId]);
  assert.equal((await checkReview(db(), post.id)).ok, true);

  const withoutAlt = await service.choose(editor, { postId: post.id, generationId: second.id });
  assert.deepEqual([withoutAlt.reviewed, withoutAlt.alt], [false, '']);
  assert.deepEqual(await checkReview(db(), post.id), { ok: false, unreviewed: [second.id] });
  assert.deepEqual((await rows()).filter((r) => r.id === first.id).map((r) => [r.chosen, r.reviewedAt, r.reviewedById]), [[false, null, null]], 'an image let go keeps no review');
});

test('a section image changed after its review needs a new review too, and a cover is unaffected by it', async () => {
  const { service } = build({ db: db() });
  const { checkReview } = modules.useCases;
  const [cover] = await service.request(contributor, { postId: post.id, purpose: 'cover' });
  const [section] = await service.request(contributor, { postId: post.id, purpose: 'section' });
  await service.choose(editor, { postId: post.id, generationId: cover.id, alt: 'A cover' });
  await service.choose(editor, { postId: post.id, generationId: section.id, alt: 'A section' });
  assert.equal((await checkReview(db(), post.id)).ok, true);
  await service.choose(contributor, { postId: post.id, generationId: section.id, alt: 'Another section text' });
  assert.deepEqual(await checkReview(db(), post.id), { ok: false, unreviewed: [section.id] });
});

test('the publish check also covers a cover that was set by something other than a choice', async () => {
  const { service } = build({ db: db() });
  const { checkReview } = modules.useCases;
  const [a, b] = await service.request(contributor, { postId: post.id, purpose: 'cover' });
  await service.choose(editor, { postId: post.id, generationId: a.id, alt: 'Hills in layers of paper' });
  await service.choose(contributor, { postId: post.id, generationId: b.id, alt: 'Another picture' });
  await service.review(editor, { postId: post.id, generationId: b.id });
  assert.deepEqual(await checkReview(db(), post.id), { ok: true, unreviewed: [] });

  const [rowA] = (await rows()).filter((r) => r.id === a.id);
  await db().update(schema.posts).set({ coverMediaId: rowA.mediaAssetId }).where(eq(schema.posts.id, post.id));
  assert.deepEqual(await checkReview(db(), post.id), { ok: false, unreviewed: [a.id] });
  await service.choose(editor, { postId: post.id, generationId: a.id });
  assert.deepEqual(await checkReview(db(), post.id), { ok: true, unreviewed: [] });
});

test('the choose transaction reads the post, the media and the actor from the database, never from the caller', async () => {
  const { service } = build({ db: db() });
  const other = await makeUser(db(), 'contributor');
  const [mine] = await service.request(contributor, { postId: post.id, purpose: 'cover' });
  const otherPost = await makePost(db(), { createdBy: other });
  const [theirs] = await service.request(other, { postId: otherPost.id, purpose: 'cover' });
  const choose = (actor, generationId) => codeOf(modules.repository.markChosen(db(), { actor, generationId, alt: 'x', now: new Date() }));

  assert.equal(await choose(other, mine.id), 'not-found', 'someone who may not edit the post');
  assert.equal(await choose({ ...other, role: 'reader' }, theirs.id), 'forbidden');

  const [row] = (await rows()).filter((r) => r.id === mine.id);
  await db().update(schema.mediaAssets).set({ postId: otherPost.id }).where(eq(schema.mediaAssets.id, row.mediaAssetId));
  assert.equal(await choose(contributor, mine.id), 'not-found', 'a media row that belongs to another post');
  await db().update(schema.mediaAssets).set({ postId: post.id }).where(eq(schema.mediaAssets.id, row.mediaAssetId));
  assert.equal(await choose(contributor, mine.id), 'resolved');
  assert.equal(await choose(contributor, '00000000-0000-7000-8000-000000000000'), 'not-found');

  const failed = build({ db: db(), provider: recordingProvider({ fail: new ProviderError('moderated') }) });
  const [broken] = await failed.service.request(contributor, { postId: post.id, purpose: 'section' });
  assert.equal(await choose(contributor, broken.id), 'not-found', 'a generation with no image');
  const reviewing = (actor, generationId) => codeOf(modules.repository.markReviewed(db(), { actor, generationId, alt: 'x', now: new Date() }));
  assert.equal(await reviewing(contributor, mine.id), 'forbidden');
  assert.equal(await reviewing(editor, theirs.id), 'not-choosable', 'an image nobody chose is not reviewed');
});

test('a contributor works only on posts they started or are an author of; a reader on none; an editor on any', async () => {
  const { service } = build({ db: db() });
  const bylineless = await makeUser(db(), 'contributor');
  const stranger = await makeUser(db(), 'reader');
  assert.equal(await codeOf(service.request(bylineless, { postId: post.id, purpose: 'cover' })), 'not-found');
  assert.equal(await codeOf(service.request(stranger, { postId: post.id, purpose: 'cover' })), 'forbidden');
  assert.equal(await codeOf(service.request(contributor, { postId: '00000000-0000-7000-8000-000000000000', purpose: 'cover' })), 'not-found');
  const { author, actor: other } = await makeAuthor(db(), bylineless);
  const shared = await makePost(db(), { createdBy: contributor, authorIds: [author.id] });
  assert.equal(await codeOf(service.request(other, { postId: shared.id, purpose: 'cover' })), 'resolved');
  // A published post's byline is post_authors, not the draft's list
  const published = await makePost(db(), { createdBy: contributor });
  assert.equal(await codeOf(service.request(other, { postId: published.id, purpose: 'cover' })), 'not-found');
  await db().insert(schema.postAuthors).values({ postId: published.id, authorId: author.id, position: 0 });
  assert.equal(await codeOf(service.request(other, { postId: published.id, purpose: 'cover' })), 'resolved');
  assert.equal(await codeOf(service.request(editor, { postId: post.id, purpose: 'cover' })), 'resolved');

  const [candidate] = await service.candidates(contributor, post.id);
  assert.equal(await codeOf(service.choose(other, { postId: post.id, generationId: candidate.id })), 'not-found');
  assert.equal(await codeOf(service.readCandidateImage(other, { postId: post.id, generationId: candidate.id })), 'not-found');
  assert.equal(await codeOf(service.candidates(other, post.id)), 'not-found');
  assert.equal(await codeOf(service.choose(editor, { postId: published.id, generationId: candidate.id })), 'not-found', 'the post in the request is the generation\'s own');
  assert.equal(await codeOf(service.usage(stranger)), 'forbidden');
});

test('the person who may see a candidate reads its bytes, before and after it is chosen', async () => {
  const { service } = build({ db: db() });
  const [candidate] = await service.request(contributor, { postId: post.id, purpose: 'cover' });
  const before = await service.readCandidateImage(contributor, { postId: post.id, generationId: candidate.id });
  assert.equal(before.mime, 'image/webp');
  assert.equal((await sharp(Buffer.from(before.bytes)).metadata()).format, 'webp');
  await service.choose(contributor, { postId: post.id, generationId: candidate.id });
  assert.equal((await service.readCandidateImage(editor, { postId: post.id, generationId: candidate.id })).mime, 'image/webp');
});

test('with the adapter off nothing runs, and a style that was never synced stops the request', async () => {
  const off = build({ db: db(), enabled: false });
  assert.equal(await codeOf(off.service.request(contributor, { postId: post.id, purpose: 'cover' })), 'disabled');
  assert.equal(await codeOf(off.service.choose(contributor, { postId: post.id, generationId: post.id })), 'disabled');
  assert.equal((await rows()).length, 0);

  await db().delete(schema.styleVersions);
  const { service } = build({ db: db() });
  assert.equal(await codeOf(service.request(contributor, { postId: post.id, purpose: 'cover' })), 'not-synced');
  await modules.sync.syncStyleVersions(database.client, modules.styles.stylePresets.map(({ file }) => file), () => crypto.randomUUID());
});

test('the stand-in provider and art director together make the whole flow, as the e2e will', async () => {
  const { service, storage } = build({ db: db(), provider: modules.standInProvider.createStandInProvider(), artDirector: recordingDirector(modules.standInDirector.createStandInArtDirector(modules.styles.activeStyle.preset)) });
  const candidates = await service.request(contributor, { postId: post.id, purpose: 'cover' });
  assert.deepEqual(candidates.map((c) => c.status), ['succeeded', 'succeeded', 'succeeded']);
  const chosen = await service.choose(contributor, { postId: post.id, generationId: candidates[1].id, alt: 'Layered paper hills' });
  const widths = [...storage.objects.keys()].filter((key) => key.startsWith('media/')).map((key) => Number(key.match(/(\d+)\.webp$/)[1])).sort((a, b) => a - b);
  assert.deepEqual(widths, [640, 1280]);
  assert.match(chosen.publicUrl, /\/1280\.webp$/);
  assert.equal(memoryStorage().objects.size, 0);
});
