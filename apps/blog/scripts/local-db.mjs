// A local Postgres for dev, e2e and CI: PGlite (Postgres 17 in WASM) served on the wire protocol, so the app uses the same pg driver as on Neon.
// --memory gives a fresh database per run (e2e); otherwise data persists in apps/blog/.pglite. Never a real service.
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

const args = new Set(process.argv.slice(2));
const port = Number(process.env.LOCAL_DB_PORT ?? 5433);
const db = await PGlite.create(args.has('--memory') ? undefined : new URL('../.pglite', import.meta.url).pathname);
const server = new PGLiteSocketServer({ db, port, host: '127.0.0.1', maxConnections: 8 });
await server.start();
console.log(`local postgres ready on postgres://postgres@127.0.0.1:${port}/postgres`);
const stop = async () => { await server.stop(); await db.close(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
