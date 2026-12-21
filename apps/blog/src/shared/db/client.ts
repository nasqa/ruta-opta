import 'server-only';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { env } from '../env';
import * as schema from './schema';

// One pool per server instance (kept on globalThis so dev reloads do not leak pools). Production: Neon's pooled endpoint with a small max per
// function instance. Local: PGlite behind pglite-socket, max 1 so transactions never interleave on its single session
const createDb = () => {
  const { DATABASE_URL, DATABASE_POOL_MAX } = env();
  const pool = new Pool({ connectionString: DATABASE_URL, max: DATABASE_POOL_MAX, idleTimeoutMillis: 10_000 });
  return drizzle({ client: pool, schema });
};

type Db = ReturnType<typeof createDb>;
const holder = globalThis as unknown as { blogDb?: Db };
export const db = (): Db => (holder.blogDb ??= createDb());
export type Transaction = Parameters<Parameters<Db['transaction']>[0]>[0];
