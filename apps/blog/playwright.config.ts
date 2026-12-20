import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { defineConfig, devices } from '@playwright/test';
import { allowlist, standInDir } from './e2e/support';

// Its own ports, so the run never lands on the dev server (3200), the landing's e2e (3100) or anyone's demo: a fresh in-memory database that
// nobody else can reach, and a server this run starts. BLOG_E2E_PORT and BLOG_E2E_DB_PORT move them for a second checkout
const port = Number(process.env.BLOG_E2E_PORT ?? 3400);
const dbPort = Number(process.env.BLOG_E2E_DB_PORT ?? 5540);
const baseURL = `http://localhost:${port}`;
const desktop = { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } };
const phone = { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } };

// Every variable in .env.example is set, the live keys blank: a set variable beats .env.local (Next never overrides one), so a stand-in that
// goes missing fails closed instead of reaching a real service through a developer's file
const standIns = parseEnv(readFileSync(join(__dirname, '.env.example'), 'utf8'));
const env = {
  ...standIns,
  SITE_URL: baseURL,
  DATABASE_URL: `postgres://postgres@127.0.0.1:${dbPort}/postgres`,
  // Every request comes from 127.0.0.1, so Better Auth's limiter would count them all as one visitor
  AUTH_RATE_LIMIT: 'off',
  // The addresses the accounts specs sign in with (one set per project, so the two projects never share a person) and where the stand-in
  // mailer writes the codes and invitations the specs read
  AUTH_ALLOWLIST: allowlist.join(','),
  STANDIN_DIR: standInDir,
};

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // CI uploads the report and the failure traces (test-results/) when a run fails; open: 'never' keeps a local failure from blocking
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL, trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: desktop },
    { name: 'phone', use: phone },
  ],
  webServer: [
    { command: 'node scripts/local-db.mjs --memory', port: dbPort, reuseExistingServer: false, env: { ...env, LOCAL_DB_PORT: String(dbPort) } },
    // Serves the last `next build`: build first (docs: apps/blog/AGENTS.md). The seed is the same one the build read
    { command: `npm run db:migrate && npm run db:seed && npm run start -- --port ${port}`, url: `${baseURL}/es/blog`, reuseExistingServer: false, timeout: 120_000, env },
  ],
});
