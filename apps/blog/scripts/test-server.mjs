// The server e2e and the budget run against: nothing real is reachable from it. One process that
//   1. starts a throwaway PGlite on BLOG_E2E_DB_PORT, 5540 by default (in memory: a fresh database every run),
//   2. migrates it and loads the seed's schema with scripts/e2e-data.mjs (the posts the tests expect),
//   3. builds (the pages are prerendered from that data, so the build must read it) and runs `next start` on BLOG_E2E_PORT, 3400 by default,
// and stops all of it on SIGINT or SIGTERM. A worktree picks its own two ports so two runs never meet. The sample media
// live at an address that never resolves; the specs answer it from the browser's side. It never reuses a
// server, and every live key is blank, so a stray setting cannot reach a real service. E2E_SKIP_BUILD=1 keeps the last build, for iterating.
// The one thing the caller may set is what the accounts specs need: the addresses allowed to sign in and where the stand-in mailer writes
// (playwright.config.ts passes both; the budget run has no use for them and gets .env.example's).
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { applyExtras, cleanupToken, contentFor, mediaBase } from './e2e-data.mjs';

const root = new URL('..', import.meta.url).pathname;
const port = Number(process.env.BLOG_E2E_PORT ?? 3400);
const dbPort = Number(process.env.BLOG_E2E_DB_PORT ?? 5540);
const callerSets = ['AUTH_ALLOWLIST', 'STANDIN_DIR'];

// .env.example is the stand-in environment; what this run sets on top of it wins, and a blank live key stays blank even if the caller's shell has one
const standIn = Object.fromEntries(
  readFileSync(join(root, '.env.example'), 'utf8')
    .split('\n')
    .filter((line) => /^[A-Z_]+=/.test(line))
    .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]),
);
const blank = ['CLOUDFLARE_ZONE_ID', 'CLOUDFLARE_PURGE_TOKEN', 'ZEPTOMAIL_TOKEN', 'MAIL_FROM_ADDRESS', 'TURNSTILE_SECRET_KEY', 'NEXT_PUBLIC_TURNSTILE_SITE_KEY', 'R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET', 'R2_PRIVATE_BUCKET', 'ELEVENLABS_API_KEY', 'AUTH_GOOGLE_CLIENT_ID', 'AUTH_GOOGLE_CLIENT_SECRET'];
const env = {
  ...process.env,
  ...standIn,
  ...Object.fromEntries(blank.map((name) => [name, ''])),
  MAIL_ADAPTER: 'stand-in',
  CAPTCHA_ADAPTER: 'stand-in',
  STORAGE_ADAPTER: 'stand-in',
  CACHE_PURGE_ADAPTER: 'stand-in',
  // Not a secret: it only opens the retry route of a server this run starts and nobody else can reach
  MEDIA_CLEANUP_TOKEN: cleanupToken,
  ILLUSTRATION_ADAPTER: 'stand-in',
  ART_DIRECTOR_ADAPTER: 'stand-in',
  DATABASE_URL: `postgres://postgres@127.0.0.1:${dbPort}/postgres`,
  SITE_URL: `http://localhost:${port}`,
  MEDIA_PUBLIC_BASE_URL: mediaBase,
  BLOG_INDEXING: 'off',
  // All e2e traffic comes from 127.0.0.1
  AUTH_RATE_LIMIT: 'off',
  ...Object.fromEntries(callerSets.filter((name) => process.env[name]).map((name) => [name, process.env[name]])),
};
delete env.NODE_ENV;

const children = [];
const stop = (code = 0) => {
  children.forEach((child) => child.kill('SIGTERM'));
  setTimeout(() => process.exit(code), 500);
};
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());

const run = (command, args, options = {}) =>
  new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: root, env, stdio: ['ignore', 'inherit', 'inherit'], ...options });
    children.push(child);
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${command} ${args.join(' ')} exited with ${code}`))));
  });


const db = spawn('node', ['scripts/local-db.mjs', '--memory'], { cwd: root, env: { ...env, LOCAL_DB_PORT: String(dbPort) }, stdio: ['ignore', 'pipe', 'inherit'] });
children.push(db);
await new Promise((resolve, reject) => {
  db.stdout.on('data', (chunk) => String(chunk).includes('ready') && resolve(undefined));
  db.on('exit', () => reject(new Error('the throwaway database did not start (is its port taken?)')));
});

try {
  await run('node', ['scripts/migrate.mjs']);
  const content = join(mkdtempSync(join(tmpdir(), 'blog-e2e-')), 'content.json');
  writeFileSync(content, JSON.stringify(contentFor()));
  await run('node', ['scripts/seed.mjs', '--content', content]);
  const client = new pg.Client({ connectionString: env.DATABASE_URL });
  await client.connect();
  await applyExtras(client);
  await client.end();
  if (!process.env.E2E_SKIP_BUILD) await run('npx', ['next', 'build']);
  await run('npx', ['next', 'start', '--port', String(port)]);
} catch (error) {
  console.error(error);
  stop(1);
}
