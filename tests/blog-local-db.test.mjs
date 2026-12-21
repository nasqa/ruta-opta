import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { after, before, test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';
import { startSessionServer } from '../apps/blog/scripts/pglite-session-server.mjs';

// The local database of dev, e2e and CI: one PGlite session served to several connections. The e2e's app keeps a connection and a test opens a
// short-lived one for every seed or check, so their statements must never mix. pglite-socket's own queue let them: one client's Parse landed
// between another's Parse and Bind, which then ran the wrong statement, failed with "bind message supplies 1 parameters", or answered with a row
// that belonged to somebody else
const writers = 4;
const rounds = 60;
const tables = Array.from({ length: writers + 1 }, (_, index) => `w${index}`);
let db;
let server;
let url;

before(async () => {
  db = await PGlite.create();
  for (const table of tables) await db.exec(`create table ${table} (id int primary key, v text not null)`);
  server = await startSessionServer({ db, port: 0 });
  url = `postgres://postgres@127.0.0.1:${server.port}/postgres`;
});
after(async () => {
  await server.stop();
  await db.close();
});

const connect = async () => {
  const client = new pg.Client({ connectionString: url });
  await client.connect();

  return client;
};

test('a connection that stays open and short-lived ones write side by side, each statement run for the client that sent it', async () => {
  const problems = [];
  let running = true;
  const app = (async () => {
    const client = await connect();
    let count = 0;
    while (running) {
      count++;
      await client.query('begin');
      await client.query('insert into w0 (id, v) values ($1, $2)', [count, `t${count}`]);
      await client.query('select count(*)::int from w0 where id > $1', [count - 5]);
      await client.query('commit');
    }
    await client.end();

    return count;
  })();
  const writer = async (index) => {
    for (let id = 0; id < rounds; id++) {
      const client = await connect();
      try {
        // Each client has its own table and so its own statement text: one that runs another's shows as an error, a missing row or a stranger's row
        await client.query(`insert into w${index} (id, v) values ($1, $2)`, [id, `v${index}-${id}`]);
        const { rows } = await client.query(`select v from w${index} where id = $1`, [id]);
        if (rows[0]?.v !== `v${index}-${id}`) problems.push(`w${index} read back ${JSON.stringify(rows[0])}`);
      } catch (error) {
        problems.push(`w${index}: ${error.message}`);
      } finally {
        await client.end();
      }
    }
  };
  await Promise.all(Array.from({ length: writers }, (_, index) => writer(index + 1)));
  running = false;
  const committed = await app;

  assert.deepEqual(problems, []);
  for (let index = 1; index <= writers; index++) assert.equal((await db.query(`select count(*)::int as n from w${index}`)).rows[0].n, rounds);
  assert.equal((await db.query('select count(*)::int as n from w0')).rows[0].n, committed);
});

test('a transaction keeps the session until it ends, so another connection waits for it', async () => {
  const [owner, other] = [await connect(), await connect()];
  await owner.query('begin');
  await owner.query("insert into w0 (id, v) values (-1, 'inside')");
  const waiting = other.query('select count(*)::int as n from w0 where id = -1');
  assert.equal(await Promise.race([waiting.then(() => 'answered'), sleep(150).then(() => 'waiting')]), 'waiting');
  await owner.query('commit');

  assert.equal((await waiting).rows[0].n, 1);
  await Promise.all([owner.end(), other.end()]);
});

test('a connection that leaves inside a transaction takes it with it, and the next one finds the session clean', async () => {
  const leaver = await connect();
  await leaver.query('begin');
  await leaver.query("insert into w0 (id, v) values (-2, 'left behind')");
  await leaver.end();
  const next = await connect();
  await next.query("insert into w0 (id, v) values (-3, 'kept')");

  assert.deepEqual((await next.query('select id from w0 where id in (-2, -3) order by id')).rows, [{ id: -3 }]);
  await next.end();
});
