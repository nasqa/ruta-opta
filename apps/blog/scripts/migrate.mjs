// Applies drizzle/ migrations under a Postgres advisory lock, so two runs (CI jobs, two deploys) never migrate at once.
// Uses DATABASE_URL_UNPOOLED when set: an advisory lock needs one session, which a transaction-mode pooler does not keep.
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { syncStyles } from './sync-styles.mjs';

const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url) throw new Error('Set DATABASE_URL (or DATABASE_URL_UNPOOLED) to migrate.');

const lockKey = 7_200_712_001; // arbitrary, constant: "blog migrations"
const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query('select pg_advisory_lock($1)', [lockKey]);
  await migrate(drizzle({ client }), { migrationsFolder: new URL('../drizzle', import.meta.url).pathname });
  console.log('migrations applied');
  // Under the same lock: the app refuses a style version whose row is missing or different
  await syncStyles(client);
} finally {
  await client.query('select pg_advisory_unlock($1)', [lockKey]).catch(() => {});
  await client.end();
}
