import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page, type TestInfo } from '@playwright/test';
import pg from 'pg';

const dbPort = Number(process.env.BLOG_E2E_DB_PORT ?? 5540);
export const databaseUrl = `postgres://postgres@127.0.0.1:${dbPort}/postgres`;
// Where the stand-in mailer writes (the server's STANDIN_DIR): the specs read the sign-in codes and invitations from here
export const standInDir = join(__dirname, '..', '.standin', 'e2e-accounts');
const outbox = join(standInDir, 'outbox');

// One set of people per project: desktop and phone run at the same time against one database, so they must never share a person
// (a code replaces the one before it for the same address, so tests that run side by side never share one)
export const people = [
  'signin', 'capitals', 'wrongcode', 'injection', 'admin', 'editor', 'viewer', 'invitee', 'drafter', 'bylined',
  // reactions.spec.ts: one person per test, so two tests never share a reader's reaction or burst window
  'supporter', 'toggler', 'cacher', 'staler', 'speeder', 'leaver', 'dropper', 'looker',
] as const;
export const projects = ['desktop', 'phone'] as const;
export const allowlist = projects.flatMap((project) => people.map((person) => `${project}-${person}@example.test`));

export const address = (info: TestInfo, person: (typeof people)[number] | 'stranger') => `${info.project.name}-${person}@example.test`;

type Mail = { file: string; to: string; subject: string; text: string; html?: string };
const readOutbox = (): Mail[] => {
  try {
    return readdirSync(outbox)
      .sort()
      .map((file) => ({ file, ...JSON.parse(readFileSync(join(outbox, file), 'utf8')) }));
  } catch {
    return [];
  }
};

// What the outbox holds now, so a later wait only sees what came after
export const outboxMark = () => new Set(readOutbox().map(({ file }) => file));

export const waitForMail = async (to: string, mark: Set<string>) => {
  let found: Mail | undefined;
  await expect
    .poll(
      () => {
        found = readOutbox().findLast((mail) => mail.to === to.toLowerCase() && !mark.has(mail.file));
        return Boolean(found);
      },
      { message: `a message to ${to}`, timeout: 15_000 },
    )
    .toBe(true);
  return found as Mail;
};

export const mailsAfter = (to: string, mark: Set<string>) => readOutbox().filter((mail) => mail.to === to.toLowerCase() && !mark.has(mail.file));

export const codeOf = (mail: Mail) => mail.text.match(/\n(\d{6})\n/)?.[1] ?? '';

// The sign-in form as a person uses it: the address, then the six digits that come to it
export const requestCode = async (page: Page, to: string) => {
  const mark = outboxMark();
  await page.getByRole('textbox', { name: 'Tu correo' }).fill(to);
  await page.getByRole('textbox', { name: 'Tu correo' }).press('Enter');
  await expect(page.getByRole('textbox', { name: 'Dígito 1 de 6' })).toBeVisible();
  return codeOf(await waitForMail(to, mark));
};

export const signInOnThisPage = async (page: Page, to: string) => {
  const code = await requestCode(page, to);
  await page.getByRole('textbox', { name: 'Dígito 1 de 6' }).pressSequentially(code);
};

export const signIn = async (page: Page, to: string, next?: string) => {
  await page.goto(next ? `/es/blog/entrar?next=${encodeURIComponent(next)}` : '/es/blog/entrar');
  await signInOnThisPage(page, to);
  await page.waitForURL(`**${next ?? '/es/blog'}`);
};

export const withDb = async <T>(run: (client: pg.Client) => Promise<T>) => {
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
};

// The real bootstrap script, run against the run's own database
export const grantRole = (email: string, role: string) =>
  execFileSync('node', [join(__dirname, '..', 'scripts', 'grant-role.mjs'), email, role], { env: { ...process.env, DATABASE_URL: databaseUrl }, stdio: 'pipe' });
