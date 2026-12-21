import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test as base, type Page, type TestInfo } from '@playwright/test';
import pg from 'pg';
import sharp from 'sharp';
import { mediaBase } from '../scripts/e2e-data.mjs';

export { expect };
export { fixtures, mediaBase } from '../scripts/e2e-data.mjs';

// Its own ports (scripts/test-server.mjs reads the same two): never the dev server (3200), the landing's e2e (3100) or anyone's demo
export const port = Number(process.env.BLOG_E2E_PORT ?? 3400);
export const origin = `http://localhost:${port}`;
const dbPort = Number(process.env.BLOG_E2E_DB_PORT ?? 5540);
export const databaseUrl = `postgres://postgres@127.0.0.1:${dbPort}/postgres`;
// Where the stand-in mailer writes (the server's STANDIN_DIR): the specs read the sign-in codes and invitations from here
export const standInDir = join(__dirname, '..', '.standin', 'e2e-accounts');
const outbox = join(standInDir, 'outbox');

// The accounts, smoke and reactions specs do not depend on the colour scheme, so they run on the light pair only (playwright.config.ts skips them on the dark one).
// One set of people per project that runs them: desktop and phone run at the same time against one database, so they must never share a person
// (a code replaces the one before it for the same address, so tests that run side by side never share one)
export const lightProjects = ['desktop-light', 'phone-light'] as const;
export const people = [
  'signin', 'capitals', 'wrongcode', 'injection', 'admin', 'editor', 'viewer', 'invitee', 'drafter', 'bylined',
  // reactions.spec.ts: one person per test, so two tests never share a reader's reaction or burst window
  'supporter', 'toggler', 'cacher', 'staler', 'speeder', 'leaver', 'dropper', 'looker',
  // illustrations.spec.ts: the writer who asks for pictures, the editor who reviews them, and a writer with no part in the post
  'drawer', 'reviewer', 'outsider',
  // accounts.spec.ts: the person who deletes an account that has an upload no published post shows, and the one who accepts an invitation before the page has hydrated
  'departing', 'latecomer',
  // accounts.spec.ts: the first admin, who signs in once before the script raises them
  'founder',
] as const;
// editor.spec.ts publishes real posts, which change the index, the feed and the term pages every other spec reads, so it runs in projects of its own
// after all the others have finished (playwright.config.ts): an admin who invites and publishes, the contributor who writes, and a reader
export const editorProjects = ['editor-desktop', 'editor-phone'] as const;
export const editorPeople = ['chief', 'writer', 'bystander', 'illustrator', 'passerby'] as const;
export const allowlist = [
  ...lightProjects.flatMap((project) => people.map((person) => `${project}-${person}@example.test`)),
  ...editorProjects.flatMap((project) => editorPeople.map((person) => `${project}-${person}@example.test`)),
];

export const address = (info: TestInfo, person: (typeof people)[number] | (typeof editorPeople)[number] | 'stranger') => `${info.project.name}-${person}@example.test`;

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

// The real bootstrap script, run against the run's own database. The e2e signs people in with the e-mailed code, so it may make their row
// before their first sign-in (--precreate); grantRoleToExisting is the production path, which needs the person to have signed in once
const runGrantRole = (...args: string[]) =>
  execFileSync('node', [join(__dirname, '..', 'scripts', 'grant-role.mjs'), ...args], { env: { ...process.env, DATABASE_URL: databaseUrl }, stdio: 'pipe' });
export const grantRole = (email: string, role: string) => runGrantRole(email, role, '--precreate');
export const grantRoleToExisting = (email: string, role: string) => runGrantRole(email, role);

// The object store's address never resolves, so the browser is answered here: a plain picture in the format the key names, sized by the key
// (`-960.`, `-800x450.`; 16:9 otherwise, the OG card 1200 by 630). Nothing leaves the machine
const picture = async (pathname: string) => {
  const [, width, height] = /-(\d+)(?:x(\d+))?\.\w+$/.exec(pathname) ?? [];
  const og = pathname.startsWith('/og/');
  const w = og ? 1200 : Number(width ?? 640);
  const h = og ? 630 : Number(height ?? Math.round((w * 9) / 16));
  const extension = pathname.split('.').pop() ?? '';
  const format = ({ avif: 'avif', webp: 'webp', jpg: 'jpeg', jpeg: 'jpeg', png: 'png' } as Record<string, 'avif' | 'webp' | 'jpeg' | 'png'>)[extension];
  if (!format) return undefined;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#8a9b7e"/><circle cx="${w / 2}" cy="${h / 2}" r="${h / 4}" fill="#f4efe6"/></svg>`;

  return { body: await sharp(Buffer.from(svg)).toFormat(format).toBuffer(), contentType: `image/${format}` };
};

export const test = base.extend({
  context: async ({ context }, provide) => {
    await context.route(`${mediaBase}**`, async (route) => {
      const found = await picture(new URL(route.request().url()).pathname);
      return found ? route.fulfill({ status: 200, ...found }) : route.fulfill({ status: 404 });
    });
    await provide(context);
  },
});

export const wcagViolations = async (page: Page) =>
  (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()).violations;

// What a status, a header or the markup says does not depend on the viewport or the colour scheme: those specs run on one project
export const onceOnly = () =>
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-light', 'the same on every project: it runs once');
  });
