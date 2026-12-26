import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { eq, isNull } from 'drizzle-orm';
import './support/next-resolution.mjs';
import './support/next-intl-server.mjs';
import './support/server-only.mjs';

// The rules of the writing screen on a real Postgres in this process (PGlite) with the app's migrations: who may do what is asked of every one of them,
// because each is a Server Action anyone can call. Publishing itself invalidates Next's cache and runs in the e2e; its refusals are here
const blog = join(import.meta.dirname, '../apps/blog');
Object.assign(process.env, {
  SITE_URL: 'https://www.rutaopta.org',
  DATABASE_URL: 'postgres://postgres@127.0.0.1:1/postgres',
  BETTER_AUTH_SECRET: 'test-secret-that-is-at-least-32-characters-long',
  AUTH_ALLOWLIST: 'writer@example.test',
  MAIL_ADAPTER: 'stand-in',
  CAPTCHA_ADAPTER: 'stand-in',
  STORAGE_ADAPTER: 'stand-in',
  CACHE_PURGE_ADAPTER: 'stand-in',
});
const { bodyWith, makeAuthor, makePost, makeUpload, makeUser, memoryStorage, openDatabase, publishPost, recordingPurge, world } = await import('./support/media-world.mjs');
const { client, db } = await openDatabase();
globalThis.blogDb = db;
const { schema } = world;
const at = (path) => import(join(blog, 'src/modules', path));
const { deskLimit, selectDesk, selectTrash, trashLimit } = await at('editor/desk-list.ts');
const { latestSubmitted, loadPost, moveStatus, returnToWriter, saveDraft, usableCover } = await at('editor/drafts.ts');
const { listRevisions, readRevision, restoreRevision } = await at('editor/history.ts');
const { createLabel, nameInEnglish, selectLabelNames } = await at('editor/labels.ts');
const { publish, unpublish } = await at('editor/publish.ts');
const { purgeTrash, restorePost, trashPost } = await at('editor/trash.ts');
const { changeRole, selectMembers } = await at('accounts/team.ts');
const { createInviteRecord, findInvite, renewInviteRecord, revokeInviteRecord, selectInviteSummaries } = await at('accounts/invites.ts');
const { deleteAccountRecord } = await at('accounts/account-deletion.ts');

after(() => client.close());

const person = async (role) => (await makeAuthor(db, await makeUser(db, role))).actor;
const doc = (text) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
const draft = (id, version, change = {}) => ({ id, version, title: 'Un título', summary: '', format: 'story', body: doc('Un texto.'), taxonomy: { authorIds: [], termIds: [], primaryTopicId: null }, ...change });
const start = async (actor, change) => {
  const id = randomUUID();
  const saved = await saveDraft(actor, draft(id, null, change));
  assert.equal(saved.status, 'ok');

  return { id, version: saved.version, missing: saved.missing };
};
const revisions = (postId, kind) => db.select().from(schema.postRevisions).where(eq(schema.postRevisions.postId, postId)).then((rows) => rows.filter((row) => row.kind === kind));
const storage = memoryStorage();
const media = world.lifecycle.createMediaLifecycle({ db, storage, purge: recordingPurge() });
const reader = await makeUser(db, 'reader');
const writer = await person('contributor');
const stranger = await person('contributor');
const editor = await person('editor');

test('the first save makes the post, with its writer signing, and the same save sent twice makes one', async () => {
  const { id, missing } = await start(writer);
  assert.deepEqual(missing, []);
  const row = await loadPost(id);
  assert.deepEqual([row.createdById, row.draftTaxonomy.authorIds, row.status], [writer.userId, [writer.authorId], 'draft']);
  assert.equal((await saveDraft(writer, draft(id, null, { title: 'Otra vez' }))).status, 'ok', 'the answer was lost and it is sent again');
  assert.equal((await loadPost(id)).title, 'Otra vez');
  assert.equal((await saveDraft(stranger, draft(id, null))).error, 'notFound', 'an id somebody else has is not a way in');
  assert.equal((await saveDraft(editor, draft(id, null))).error, 'notFound', 'nor for an editor, who opens it by its version');
  assert.equal((await saveDraft(reader, draft(randomUUID(), null))).error, 'forbidden');
  assert.equal((await saveDraft(writer, draft(randomUUID(), new Date().toISOString()))).error, 'notFound');
});

test('no one touches a post they have no part in: save, submit, versions, restore, trash', async () => {
  const { id, version } = await start(writer);
  const [revision] = await db.insert(schema.postRevisions).values({ postId: id, kind: 'snapshot', title: 'x', summary: '', body: doc('x'), format: 'story', taxonomy: { authorIds: [], termIds: [], primaryTopicId: null } }).returning();
  for (const who of [stranger, reader]) {
    assert.equal((await saveDraft(who, draft(id, version))).error, 'notFound');
    assert.equal((await moveStatus(who, { id, version }, 'in_review')).error, 'notFound');
    assert.equal((await listRevisions(who, id)).error, 'notFound');
    assert.equal((await readRevision(who, { id, revisionId: revision.id })).error, 'notFound');
    assert.equal((await restoreRevision(who, { id, version, revisionId: revision.id })).error, 'notFound');
    assert.equal((await trashPost(who, id, media)).error, 'notFound');
  }
  const other = await start(stranger);
  assert.equal((await readRevision(stranger, { id: other.id, revisionId: revision.id })).error, 'notFound', 'a version of one post is not read through another');
  assert.equal((await loadPost(id)).updatedAt.toISOString(), version, 'and nothing moved');
});

test('publishing, returning and taking down are for editors, on what they read', async () => {
  const { id, version } = await start(writer);
  await moveStatus(writer, { id, version }, 'in_review');
  const { id: revisionId } = await latestSubmitted(id);
  for (const who of [writer, stranger, reader]) {
    assert.equal((await publish(who, { id, revisionId }, {}, async () => true, media)).error, 'forbidden');
    assert.equal((await returnToWriter(who, { id, revisionId, note: 'x' })).error, 'forbidden');
    assert.equal((await unpublish(who, { id, version }, media)).error, 'forbidden');
  }
  // Another post's revision, or an older submission, is not what is in review
  assert.equal((await publish(editor, { id, revisionId: randomUUID() }, {}, async () => true, media)).error, 'conflict');
  const again = await saveDraft(writer, draft(id, (await loadPost(id)).updatedAt.toISOString(), { title: 'Más nuevo' }));
  await moveStatus(writer, { id, version: again.version }, 'in_review');
  assert.equal((await returnToWriter(editor, { id, revisionId, note: 'vieja' })).error, 'conflict');
  assert.equal((await publish(editor, { id, revisionId }, {}, async () => true, media)).error, 'conflict');
});

test('writing on after sending does not change what the editors have, and a return with a note does not disturb who is writing', async () => {
  const { id, version } = await start(writer);
  const sent = await moveStatus(writer, { id, version }, 'in_review');
  const later = await saveDraft(writer, draft(id, sent.version, { body: doc('Un texto. Y más.') }));
  const submitted = await latestSubmitted(id);
  assert.deepEqual(submitted.body, doc('Un texto.'));
  assert.equal(submitted.summary, 'Un texto.', 'the revision holds the summary it would go out with');
  assert.equal((await returnToWriter(editor, { id, revisionId: submitted.id, note: 'Falta algo.' })).status, 'ok');
  assert.equal((await latestSubmitted(id)).note, 'Falta algo.');
  assert.equal((await loadPost(id)).status, 'draft');
  assert.equal((await saveDraft(writer, draft(id, later.version, { body: doc('Sigo.') }))).status, 'ok', 'the open tab still has the right version');
});

test('a stale save is refused with both texts kept, and choosing one keeps the other', async () => {
  const { id, version } = await start(writer);
  await saveDraft(editor, draft(id, version, { body: doc('Lo de edición.') }));
  const refused = await saveDraft(writer, draft(id, version, { body: doc('Lo mío.') }));
  assert.equal(refused.error, 'conflict');
  assert.deepEqual(refused.conflict.current.lines, ['Lo de edición.']);
  assert.deepEqual((await revisions(id, 'conflict')).map((row) => [row.body, row.createdById]), [[doc('Lo mío.'), writer.userId]]);
  assert.equal((await saveDraft(writer, draft(id, refused.conflict.version, { body: doc('Lo mío.'), overOther: true }))).status, 'ok');
  assert.deepEqual((await revisions(id, 'conflict')).map((row) => row.body.content[0].content[0].text).sort(), ['Lo de edición.', 'Lo mío.']);
});

test('a text emptied or replaced can be brought back, whatever the hour', async () => {
  const long = 'Una historia contada con calma, desde el territorio y con las voces de quienes la viven.';
  const { id, version } = await start(writer, { body: doc(long) });
  const wiped = await saveDraft(writer, draft(id, version, { body: doc('x') }));
  assert.deepEqual((await revisions(id, 'snapshot')).map((row) => row.body), [doc(long)], 'most of it went at once');
  // A small change in a later sitting keeps what was there as well
  await db.update(schema.posts).set({ createdAt: new Date(Date.now() - 86_400_000), updatedAt: new Date(wiped.version) }).where(eq(schema.posts.id, id));
  await db.update(schema.postRevisions).set({ createdAt: new Date(Date.now() - 3_600_000) }).where(eq(schema.postRevisions.postId, id));
  await saveDraft(writer, draft(id, wiped.version, { body: doc('xy') }));
  assert.deepEqual((await revisions(id, 'snapshot')).map((row) => row.body.content[0].content[0].text).sort(), [long, 'x'].sort());
});

test('a cover withdrawn since does not come back with an old version, and an illustration goes out with the description approved last', async () => {
  const upload = await makeUpload(db, storage, { owner: writer });
  const { id, version } = await start(writer, { cover: { mediaId: upload.id, alt: 'Una ladera' } });
  const sent = await moveStatus(writer, { id, version }, 'in_review');
  const { id: revisionId } = await latestSubmitted(id);
  await db.update(schema.mediaAssets).set({ deletedAt: new Date() }).where(eq(schema.mediaAssets.id, upload.id));
  await restoreRevision(writer, { id, version: sent.version, revisionId });
  const row = await loadPost(id);
  assert.deepEqual([row.coverMediaId, row.coverAlt], [null, null]);
  const drawn = await makeUpload(db, storage, { owner: writer, alt: 'Aprobada' });
  await db.update(schema.mediaAssets).set({ kind: 'illustration' }).where(eq(schema.mediaAssets.id, drawn.id));
  assert.deepEqual(await usableCover({ coverMediaId: drawn.id, coverAlt: '' }), { coverMediaId: drawn.id, coverAlt: 'Aprobada' });
});

test('a restore keeps what was there, drops a picture withdrawn since and goes on deriving the summary', async () => {
  const upload = await makeUpload(db, storage, { owner: writer });
  const { id } = await start(writer, { body: bodyWith(upload.id) });
  const sent = await moveStatus(writer, { id, version: (await loadPost(id)).updatedAt.toISOString() }, 'in_review');
  const { id: revisionId } = await latestSubmitted(id);
  const changed = await saveDraft(writer, draft(id, sent.version, { title: 'Cambiado', body: doc('Cambiado.') }));
  await db.update(schema.mediaAssets).set({ deletedAt: new Date() }).where(eq(schema.mediaAssets.id, upload.id));
  assert.equal((await restoreRevision(writer, { id, version: sent.version, revisionId })).error, 'conflict');
  assert.equal((await restoreRevision(writer, { id, version: changed.version, revisionId })).status, 'ok');
  const row = await loadPost(id);
  assert.deepEqual([row.title, row.summary, JSON.stringify(row.body).includes(upload.id)], ['Un título', '', false]);
  assert.equal((await revisions(id, 'snapshot')).some((each) => each.title === 'Cambiado'), true);
});

test('a contributor puts only their own pictures in a post, in the text or as the cover, and the text is saved all the same', async () => {
  const [own, foreign] = await Promise.all([makeUpload(db, storage, { owner: writer }), makeUpload(db, storage, { owner: stranger })]);
  const { id, version } = await start(writer, { cover: { mediaId: own.id, alt: 'Mía' } });
  const saved = await saveDraft(writer, draft(id, version, { body: bodyWith(own.id, foreign.id), cover: { mediaId: foreign.id, alt: 'Ajena' } }));
  assert.deepEqual([saved.status, saved.droppedImages], ['ok', 1]);
  const row = await loadPost(id);
  assert.deepEqual([row.coverMediaId, row.coverAlt], [own.id, 'Mía']);
  assert.equal(JSON.stringify(row.body).includes(foreign.id), false);
  assert.equal((await saveDraft(writer, draft(id, saved.version, { cover: null }))).status, 'ok');
  assert.equal((await loadPost(id)).coverMediaId, null);
});

test('a label is made once however it is typed, by whoever writes, and a flood is stopped', async () => {
  const made = await createLabel(writer, 'Educación rural');
  assert.equal(made.status, 'ok');
  assert.deepEqual((await createLabel(stranger, 'educacion  RURAL')).label, made.label);
  assert.equal((await createLabel(reader, 'Lo que sea')).error, 'forbidden');
  const flood = await person('contributor');
  const answers = [];
  for (let index = 0; index < 42; index++) answers.push((await createLabel(flood, 'Educación rural')).error);
  assert.deepEqual([answers.slice(0, 40).every((error) => error === undefined), answers.at(-1)], [true, 'limit']);
});

test('the English name of a label is for editors: an address another label has or had is refused, its own comes back, and empty takes it away', async () => {
  const [one, two] = await Promise.all(['Caminos de agua', 'Voces del río'].map(async (name) => (await createLabel(writer, name)).label.id));
  const named = async (id) => (await selectLabelNames(editor)).find((label) => label.id === id).english;
  for (const who of [reader, writer]) {
    assert.equal((await nameInEnglish(who, one, 'Water paths')).error, 'forbidden');
    assert.equal(await selectLabelNames(who), null);
  }
  assert.equal(await named(one), '');
  assert.equal((await nameInEnglish(editor, one, 'Water paths')).status, 'ok');
  assert.equal((await nameInEnglish(editor, one, 'Waterways')).status, 'ok');
  assert.equal(await named(one), 'Waterways');
  for (const name of ['Waterways', 'WATER paths', 'Caminos de agua']) assert.equal((await nameInEnglish(editor, two, name)).error, 'taken', name);
  assert.equal((await nameInEnglish(editor, two, '¿?')).error, 'invalid');
  assert.equal((await nameInEnglish(editor, randomUUID(), 'Nobody')).error, 'notFound');
  assert.equal((await nameInEnglish(editor, one, 'Water paths')).status, 'ok', 'a name it had is its own');
  assert.equal((await nameInEnglish(editor, two, 'Voces del rio')).status, 'ok', 'and so is its Spanish address');
  assert.equal((await nameInEnglish(editor, one, '')).status, 'ok');
  assert.equal(await named(one), '');
  const label = (await createLabel(writer, 'Waterways')).label;
  assert.notEqual(label.id, one, 'typed in Spanish it is a label of its own');
  const [row] = await db.select().from(schema.termTranslations).where(eq(schema.termTranslations.termId, label.id));
  assert.equal(row.slug, 'waterways-2');
  const events = await db.select().from(schema.auditEvents).where(eq(schema.auditEvents.entityId, one));
  assert.equal(events.filter((event) => event.action === 'term.translated').length, 4);
});

test('the trash: out of sight, back by undo, and gone after 30 days with the pictures nobody else shows', async () => {
  const [own, shared] = await Promise.all([makeUpload(db, storage, { owner: writer }), makeUpload(db, storage, { owner: writer })]);
  const { id } = await start(writer, { body: bodyWith(own.id, shared.id) });
  await makePost(db, { createdBy: writer, body: bodyWith(shared.id) });
  const version = (await loadPost(id)).updatedAt.toISOString();
  assert.equal((await trashPost(writer, id, media)).status, 'ok');
  assert.equal(await loadPost(id), null);
  assert.equal((await saveDraft(writer, draft(id, version, { body: doc('Escrito sin saberlo.') }))).error, 'trashed');
  assert.equal((await revisions(id, 'conflict')).some((row) => JSON.stringify(row.body).includes('Escrito sin saberlo.')), true, 'and the text is kept');
  assert.equal((await saveDraft(stranger, draft(id, version))).error, 'notFound');
  assert.equal((await restorePost(stranger, id)).error, 'notFound');
  assert.equal((await restorePost(writer, id)).status, 'ok');
  assert.equal((await loadPost(id)).updatedAt.toISOString(), version);

  await trashPost(writer, id, media);
  const days = (count) => db.update(schema.posts).set({ deletedAt: new Date(Date.now() - count * 86_400_000) }).where(eq(schema.posts.id, id));
  await days(29);
  assert.equal((await purgeTrash(db, media)).posts, 0);
  await days(31);
  const { posts, queued } = await purgeTrash(db, media);
  assert.equal(posts, 1);
  await media.process(queued);
  assert.equal((await db.select().from(schema.posts).where(eq(schema.posts.id, id))).length, 0);
  assert.equal((await revisions(id, 'snapshot')).length, 0);
  assert.deepEqual([own, shared].map((asset) => asset.variants.some(({ key }) => storage.objects.has(key))), [false, true]);
});

test('a contributor cannot put a published post in the trash', async () => {
  const post = await makePost(db, { createdBy: writer, authorIds: [writer.authorId] });
  await publishPost(db, post);
  assert.equal((await trashPost(writer, post.id, media)).error, 'notFound');
});

test('roles change by an admin\'s hand only, and the last admin stays one', async () => {
  const boss = await person('admin');
  for (const who of [editor, writer, reader]) assert.equal(await changeRole(who, stranger.userId, 'admin'), 'forbidden');
  assert.equal(await changeRole(boss, boss.userId, 'editor'), 'lastAdmin');
  assert.equal(await changeRole(boss, boss.userId, 'reader'), 'lastAdmin');
  assert.equal(await changeRole(boss, reader.userId, 'editor'), 'missing', 'a reader comes in by invitation');
  const mate = await person('contributor');
  assert.equal(await changeRole(boss, mate.userId, 'admin'), 'done');
  assert.equal(await changeRole(boss, boss.userId, 'editor'), 'done');
  assert.equal(await changeRole(boss, mate.userId, 'editor'), 'forbidden', 'the role is read from the database, not from what the caller had');
  assert.equal((await selectMembers(editor)).some((member) => member.email !== null), false, 'addresses are for whoever manages the team');
  assert.equal((await selectMembers({ ...mate, role: 'admin' })).some((member) => member.email !== null), true);
});

test('an invitation is renewed or cancelled by who could have sent it, and a renewed one has another token', async () => {
  const boss = await person('admin');
  const { id, token } = await createInviteRecord(boss, { email: 'someone@example.test', role: 'editor' });
  assert.deepEqual(await createInviteRecord(boss, { email: 'someone@example.test', role: 'editor' }), { ok: false, error: 'alreadyInvited' });
  assert.equal(await renewInviteRecord(editor, id), null);
  assert.equal(await revokeInviteRecord(editor, id), 'forbidden');
  const renewed = await renewInviteRecord(boss, id);
  assert.notEqual(renewed.token, token);
  assert.equal((await selectInviteSummaries(boss)).filter((invite) => invite.id === id).length, 1);
  assert.equal(await revokeInviteRecord(boss, id), 'revoked');
  assert.equal(await renewInviteRecord(boss, id), null);
});

test('whoever loses a role, or their account, keeps no link that gives it back', async () => {
  const boss = await person('admin');
  const invite = async (actor, role) => {
    const { id, token } = await createInviteRecord(actor, { email: `${randomUUID()}@example.test`, role });
    return { id, token };
  };
  const isOpen = async (token) => (await findInvite(token)) !== undefined;

  const leaving = await person('admin');
  const [asAdmin, asContributor, bossInvite] = [await invite(leaving, 'admin'), await invite(leaving, 'contributor'), await invite(boss, 'admin')];
  const renewed = await renewInviteRecord(leaving, bossInvite.id);
  const untouched = await invite(boss, 'admin');
  assert.equal(await changeRole(boss, leaving.userId, 'editor'), 'done');
  assert.equal(await isOpen(asAdmin.token), false, 'an editor could not have sent it');
  assert.equal(await isOpen(renewed.token), false, 'they copied this link last');
  assert.equal(await isOpen(asContributor.token), true, 'an editor still invites contributors');
  assert.equal(await changeRole(boss, leaving.userId, 'reader'), 'done');
  assert.equal(await isOpen(asContributor.token), false);

  assert.deepEqual(await createInviteRecord(leaving, { email: 'late@example.test', role: 'contributor' }), { ok: false, error: 'role' }, 'the role is read again, not taken from the caller');
  assert.equal(await renewInviteRecord(leaving, untouched.id), null);

  const promised = await person('contributor');
  const [{ email }] = await db.select({ email: schema.users.email }).from(schema.users).where(eq(schema.users.id, promised.userId));
  const received = await createInviteRecord(boss, { email: email.toLowerCase(), role: 'admin' });
  assert.equal(received.ok, true);
  assert.equal(await changeRole(boss, promised.userId, 'reader'), 'done');
  assert.equal(await isOpen(received.token), false, 'nor the one another admin sent them');

  const deleted = await person('admin');
  const last = await invite(deleted, 'admin');
  assert.equal(await deleteAccountRecord(deleted.userId), true);
  assert.equal(await isOpen(last.token), false);
  assert.equal(await isOpen(untouched.token), true);
});

test('the desk brings a bounded list and the true total, by the same rule of who sees what', async () => {
  const [author, colleague, other] = [await person('contributor'), await person('contributor'), await person('contributor')];
  const day = (n) => new Date(Date.UTC(2026, 0, n));
  const write = async (by, n, change = {}) => {
    const post = await makePost(db, { createdBy: by, authorIds: [by.authorId] });
    await db.update(schema.posts).set({ title: `Entrada ${n}`, updatedAt: day(n), ...change }).where(eq(schema.posts.id, post.id));

    return post.id;
  };
  for (const n of [1, 2, 3]) await write(author, n);
  await write(author, 4, { status: 'in_review' });
  // A post of somebody else that this person signs too is theirs, and one they have no part in is not
  await write(colleague, 5, { draftTaxonomy: { authorIds: [colleague.authorId, author.authorId], termIds: [], primaryTopicId: null } });
  for (const n of [6, 7]) await write(other, n);
  const titles = ({ items }) => items.map(({ title }) => title);

  // Under the limit, and at it: everything, and nothing beyond
  for (const limit of [undefined, 6, 5]) {
    const desk = await selectDesk(author, limit);
    assert.deepEqual([titles(desk), desk.beyond], [['Entrada 5', 'Entrada 4', 'Entrada 3', 'Entrada 2', 'Entrada 1'], []], `limit ${limit}`);
  }
  // Over it: what waits for a review whatever its age, then the last ones edited, in the order of the list, and how many more of each state, of their own only
  assert.deepEqual(titles(await selectDesk(author, 1)), ['Entrada 4']);
  const oldest = await write(author, 0, { status: 'in_review' });
  const cut = await selectDesk(author, 3);
  assert.deepEqual(titles(cut), ['Entrada 5', 'Entrada 4', 'Entrada 0']);
  assert.deepEqual(cut.beyond, [{ status: 'draft', count: 3 }]);
  // More of them than the limit: the last ones edited, and the rest is counted
  assert.deepEqual((await selectDesk(author, 1)).beyond.toSorted((a, b) => a.count - b.count), [{ status: 'in_review', count: 1 }, { status: 'draft', count: 4 }]);
  await db.delete(schema.posts).where(eq(schema.posts.id, oldest));
  assert.deepEqual((await selectDesk(other, 1)).beyond, [{ status: 'draft', count: 1 }]);
  // An editor's total is everybody's
  const all = await db.$count(schema.posts, isNull(schema.posts.deletedAt));
  const seen = await selectDesk(editor, 2);
  assert.equal(seen.items.length + seen.beyond.reduce((sum, { count }) => sum + count, 0), all);
  assert.equal(await selectDesk(reader), null);
  assert.ok(deskLimit <= 1000 && trashLimit <= 200, 'measured in desk-list.ts: past that, page in the server');

  // The trash, which only who made a post sees
  for (const n of [8, 9, 10]) await write(author, n, { deletedAt: day(n) });
  await write(other, 11, { deletedAt: day(11) });
  assert.deepEqual(await selectTrash(author).then((bin) => [titles(bin), bin.beyond]), [['Entrada 10', 'Entrada 9', 'Entrada 8'], 0]);
  assert.deepEqual(await selectTrash(author, 2).then((bin) => [titles(bin), bin.beyond]), [['Entrada 10', 'Entrada 9'], 1]);
  assert.deepEqual(await selectTrash(reader), { items: [], beyond: 0 });
});

test('each post brings the dates of its life, from what was written down as it happened, and never who did it', async () => {
  const author = await person('contributor');
  const day = (n) => new Date(Date.UTC(2026, 0, n));
  const write = async (title, change = {}) => {
    const post = await makePost(db, { createdBy: author, authorIds: [author.authorId] });
    await db.update(schema.posts).set({ title, updatedAt: day(20), createdAt: day(1), ...change }).where(eq(schema.posts.id, post.id));

    return post.id;
  };
  const sent = (postId, at, note = null) => db.insert(schema.postRevisions).values({ postId, kind: 'submitted', title: 'x', summary: '', body: doc('x'), format: 'story', taxonomy: { authorIds: [], termIds: [], primaryTopicId: null }, note, createdAt: at });
  const event = (action, entityId, at) => db.insert(schema.auditEvents).values({ action, entityType: 'post', entityId, actorUserId: editor.userId, createdAt: at });

  const waits = await write('waits', { status: 'in_review' });
  await sent(waits, day(3), 'Falta algo.');
  await sent(waits, day(5));
  const returned = await write('returned');
  await sent(returned, day(4));
  await sent(returned, day(6), 'Falta algo.');
  // Taken back by its writer: nobody returned it
  const taken = await write('taken');
  await sent(taken, day(6), 'Falta algo.');
  await sent(taken, day(7));
  const down = await write('down', { status: 'unpublished', firstPublishedAt: day(8), lastPublishedAt: day(9) });
  await event('post.unpublish', down, day(8));
  await event('post.unpublish', down, day(10));
  await event('post.submit', down, day(11));
  // Its last event is older than its last publication: when it was taken down was not written
  const lost = await write('lost', { status: 'unpublished', firstPublishedAt: day(8), lastPublishedAt: day(12) });
  await event('post.unpublish', lost, day(9));
  // Sent again after it was taken down: it waits, and is not down any more
  const again = await write('again', { status: 'in_review', firstPublishedAt: day(8), lastPublishedAt: day(8) });
  await event('post.unpublish', again, day(9));
  await sent(again, day(10));

  const { items } = await selectDesk(author);
  const life = Object.fromEntries(items.map(({ title, createdAt, submittedAt, publishedAt, republishedAt, unpublishedAt, returned: back }) => [title, [createdAt, submittedAt, publishedAt, republishedAt, unpublishedAt, back]]));
  const iso = (n) => day(n).toISOString();
  assert.deepEqual(life, {
    waits: [iso(1), iso(5), null, null, null, false],
    returned: [iso(1), iso(6), null, null, null, true],
    taken: [iso(1), iso(7), null, null, null, false],
    down: [iso(1), null, iso(8), iso(9), iso(10), false],
    lost: [iso(1), null, iso(8), iso(12), null, false],
    again: [iso(1), iso(10), iso(8), iso(8), null, false],
  });
  const text = JSON.stringify(items);
  assert.ok(!text.includes(editor.userId) && !text.includes('Falta algo.'), 'who did it, and what the note says, stay in the server');
});
