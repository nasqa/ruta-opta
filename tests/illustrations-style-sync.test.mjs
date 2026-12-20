import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { promisify } from 'node:util';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { modules, openDatabase } from './support/illustrations-world.mjs';

const { sync, styles, schema } = modules;
const blog = join(import.meta.dirname, '../apps/blog');
const files = styles.stylePresets.map(({ file }) => file);
let database;

before(async () => (database = await openDatabase()));
after(() => database.client.close());

const rows = () => database.db.select().from(schema.styleVersions);

test('the sync mirrors each preset once, with its checksum and the file as written', async () => {
  const [row, ...rest] = await rows();
  assert.equal(rest.length, 0);
  assert.deepEqual([row.key, row.version, row.checksum], ['opta-paper-relief', 1, styles.activeStyle.checksum]);
  assert.deepEqual(row.preset, files[0]);
  assert.equal(sync.checksumOf(row.preset), row.checksum);
});

test('running it again changes nothing', async () => {
  const [before] = await rows();
  assert.deepEqual(await sync.syncStyleVersions(database.client, files, randomUUID), { inserted: 0, unchanged: 1 });
  assert.deepEqual(await rows(), [before]);
});

test('a version is immutable: the same version with other content fails and leaves the mirror as it was', async () => {
  const [before] = await rows();
  const edited = { ...files[0], blocks: { ...files[0].blocks, medium: `${files[0].blocks.medium} Extra.` } };
  await assert.rejects(sync.syncStyleVersions(database.client, [edited], randomUUID), /changed without a version bump/);
  assert.deepEqual(await rows(), [before]);
});

test('a new version is a new row next to the old one', async () => {
  const next = { ...files[0], version: 2, blocks: { ...files[0].blocks, medium: `${files[0].blocks.medium} Extra.` } };
  assert.deepEqual(await sync.syncStyleVersions(database.client, [...files, next], randomUUID), { inserted: 1, unchanged: 1 });
  assert.deepEqual((await rows()).map((row) => row.version).sort(), [1, 2]);
  assert.equal(await sync.syncStyleVersions(database.client, [...files, next], randomUUID).then(() => 'ok'), 'ok');
});

const freePort = () =>
  new Promise((resolve) => {
    const server = createServer().listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

test('the migrate and seed scripts run the sync, and run again without changing anything', async () => {
  const pglite = await PGlite.create();
  const port = await freePort();
  const server = new PGLiteSocketServer({ db: pglite, port, host: '127.0.0.1', maxConnections: 4 });
  await server.start();
  try {
    // Asynchronous: this process hosts the database the script talks to, and a blocked event loop would never answer it
    const run = async (script) =>
      (
        await promisify(execFile)(process.execPath, ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', join(blog, 'scripts', script)], {
          env: { ...process.env, DATABASE_URL: `postgres://postgres@127.0.0.1:${port}/postgres` },
          timeout: 60_000,
        })
      ).stdout;
    assert.match(await run('migrate.mjs'), /style versions synced: 1 new, 0 unchanged/);
    assert.match(await run('migrate.mjs'), /style versions synced: 0 new, 1 unchanged/);
    assert.match(await run('seed.mjs'), /style versions synced: 0 new, 1 unchanged/);
    const { rows: mirrored } = await pglite.query('select key, version, checksum from style_versions');
    assert.deepEqual(mirrored, [{ key: 'opta-paper-relief', version: 1, checksum: styles.activeStyle.checksum }]);
  } finally {
    await server.stop();
    await pglite.close();
  }
});
