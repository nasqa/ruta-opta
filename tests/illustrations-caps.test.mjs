import assert from 'node:assert/strict';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { build, clock, makePost, makeUser, modules, openDatabase, recordingProvider, resetGenerations } from './support/illustrations-world.mjs';

const { schema, types } = modules;
const { IllustrationError, ProviderError, ProviderUnavailableError } = types;
const { monthStart, burst } = await import(join(import.meta.dirname, '../apps/blog/src/modules/illustrations/caps.ts'));
let database;
let ana;
let ben;
let post;
let benPost;

before(async () => {
  database = await openDatabase();
  ana = await makeUser(database.db, 'contributor');
  ben = await makeUser(database.db, 'contributor');
});
after(() => database.client.close());
beforeEach(async () => {
  await resetGenerations(database.db);
  post = await makePost(database.db, { createdBy: ana });
  benPost = await makePost(database.db, { createdBy: ben });
});

const db = () => database.db;
const cover = (actor, target) => ({ actor, input: { postId: target.id, purpose: 'cover' } });
const attempt = (service, { actor, input }) => service.request(actor, input).then(() => 'resolved', (error) => (error instanceof IllustrationError ? `${error.code}:${error.message.split(': ')[1] ?? ''}` : error));
const count = async () => (await db().select().from(schema.generations)).length;

test('a month is the calendar month in Colombia, UTC-5', () => {
  assert.equal(monthStart(new Date('2026-12-31T23:30:00Z')).toISOString(), '2026-12-01T05:00:00.000Z');
  assert.equal(monthStart(new Date('2027-01-01T04:59:59Z')).toISOString(), '2026-12-01T05:00:00.000Z');
  assert.equal(monthStart(new Date('2027-01-01T05:00:00Z')).toISOString(), '2027-01-01T05:00:00.000Z');
  assert.equal(monthStart(new Date('2026-12-01T03:00:00Z')).toISOString(), '2026-11-01T05:00:00.000Z');
});

test('the per-author cap refuses a request that does not fit whole, and the usage says where the author stands', async () => {
  const { service } = build({ db: db(), caps: { author: 4, global: 100 } });
  assert.equal(await attempt(service, cover(ana, post)), 'resolved');
  assert.equal(await attempt(service, cover(ana, post)), 'cap-reached:author', 'one slot left is not enough for three');
  assert.equal(await count(), 3, 'nothing was reserved by the refused request');
  assert.deepEqual(await service.usage(ana), { author: { used: 3, cap: 4 }, globalExhausted: false });
  assert.equal(await attempt(service, cover(ben, benPost)), 'resolved', 'another author has their own cap');
});

test('the global cap holds across authors', async () => {
  const { service } = build({ db: db(), caps: { author: 100, global: 5 } });
  assert.equal(await attempt(service, cover(ana, post)), 'resolved');
  assert.equal(await attempt(service, cover(ben, benPost)), 'cap-reached:global');
  assert.equal(await count(), 3);
  assert.equal((await service.usage(ben)).globalExhausted, false);
  const { service: tight } = build({ db: db(), caps: { author: 100, global: 3 } });
  assert.equal((await tight.usage(ben)).globalExhausted, true);
});

test('a cap of zero turns generation off', async () => {
  assert.equal(await attempt(build({ db: db(), caps: { author: 0, global: 100 } }).service, cover(ana, post)), 'cap-reached:author');
  assert.equal(await attempt(build({ db: db(), caps: { author: 100, global: 0 } }).service, cover(ana, post)), 'cap-reached:global');
  assert.equal(await count(), 0);
});

test('failed and deferred renders were not charged, so they do not count; pending and succeeded ones do', async () => {
  const caps = { author: 3, global: 3 };
  const moderated = build({ db: db(), caps, provider: recordingProvider({ fail: new ProviderError('moderated') }) });
  assert.equal(await attempt(moderated.service, cover(ana, post)), 'resolved');
  assert.deepEqual((await db().select().from(schema.generations)).map((row) => row.status), ['failed', 'failed', 'failed']);
  const deferred = build({ db: db(), caps, provider: recordingProvider({ fail: new ProviderUnavailableError('paid_plan_required') }) });
  assert.equal(await attempt(deferred.service, cover(ana, post)), 'resolved');
  assert.equal((await deferred.service.usage(ana)).author.used, 0);
  const working = build({ db: db(), caps });
  assert.equal(await attempt(working.service, cover(ana, post)), 'resolved');
  assert.equal(await attempt(working.service, cover(ana, post)), 'cap-reached:author');
  assert.equal(await count(), 9);
});

test('a render that stays pending for ten minutes was killed with its function and stops counting', async () => {
  const time = clock();
  const { service } = build({ db: db(), time, caps: { author: 3, global: 3 } });
  const style = modules.styles.activeStyle;
  const [version] = await db().select().from(schema.styleVersions);
  const stuck = (minutes) => ({ postId: post.id, requestedById: ana.userId, styleVersionId: version.id, provider: 'elevenlabs', model: 'm', concept: { subject: 's', metaphor: 'm', composition: 'c', batch: 'b', position: 0 }, prompt: style.preset.name, status: 'pending', createdAt: new Date(time.now().getTime() - minutes * 60_000) });
  await db().insert(schema.generations).values([stuck(1), stuck(1), stuck(1)]);
  assert.equal(await attempt(service, cover(ana, post)), 'cap-reached:author', 'a render that started a minute ago still holds its slot');
  await resetGenerations(db());
  await db().insert(schema.generations).values([stuck(11), stuck(11), stuck(11)]);
  assert.equal(await attempt(service, cover(ana, post)), 'resolved');
  const statuses = (await db().select().from(schema.generations)).map((row) => `${row.status}:${row.error}`).sort();
  assert.deepEqual(statuses, [...Array(3).fill('failed:abandoned'), ...Array(3).fill('succeeded:null')].sort());
});

test('the count starts again with the month, as Colombia keeps it', async () => {
  const time = clock('2026-12-10T15:00:00Z');
  const { service } = build({ db: db(), time, caps: { author: 3, global: 3 } });
  assert.equal(await attempt(service, cover(ana, post)), 'resolved');
  time.set('2027-01-01T04:00:00Z'); // 23:00 on 31 December in Bogotá
  assert.equal(await attempt(service, cover(ana, post)), 'cap-reached:author');
  time.set('2027-01-01T05:00:00Z'); // midnight in Bogotá
  assert.equal(await attempt(service, cover(ana, post)), 'resolved');
  assert.equal(await count(), 6);
});

test('two requests at once never share the last slot', async () => {
  const { service } = build({ db: db(), caps: { author: 3, global: 3 } });
  const results = await Promise.all([attempt(service, cover(ana, post)), attempt(service, cover(ana, post))]);
  assert.deepEqual(results.sort(), ['cap-reached:author', 'resolved']);
  const crossed = await Promise.all([attempt(build({ db: db(), caps: { author: 100, global: 6 } }).service, cover(ben, benPost)), attempt(build({ db: db(), caps: { author: 100, global: 6 } }).service, cover(ana, post))]);
  assert.deepEqual(crossed.sort(), ['cap-reached:global', 'resolved']);
});

test('the burst limit is per person, in action_limits, and resets with its window', async () => {
  const time = clock();
  const { service } = build({ db: db(), time });
  for (let i = 0; i < burst.limit; i += 1) assert.equal(await attempt(service, cover(ana, post)), 'resolved');
  assert.equal(await attempt(service, cover(ana, post)), 'rate-limited:');
  assert.equal(await attempt(service, cover(ben, benPost)), 'resolved', 'someone else is not limited');
  const [limit] = (await db().select().from(schema.actionLimits)).filter((row) => row.key === `illustrations:request:${ana.userId}`);
  assert.equal(limit.count, burst.limit + 1);
  assert.ok(!JSON.stringify(await db().select().from(schema.actionLimits)).includes('example.test'), 'no address or email in a key');
  time.advance(burst.windowMs);
  assert.equal(await attempt(service, cover(ana, post)), 'resolved');
  assert.equal(await count(), 3 * (burst.limit + 2));
});
