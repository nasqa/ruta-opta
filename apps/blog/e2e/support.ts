import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { type Browser, type BrowserContext, expect, type Locator, type Page, type TestInfo } from '@playwright/test';
import pg from 'pg';
import sharp from 'sharp';
import en from '../messages/en.json';
import es from '../messages/es.json';
import { mediaBase } from '../scripts/e2e-data.mjs';
import { test as base } from './arrived';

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
  // accounts.spec.ts: the ones who type, or press Enter, before the page has its scripts, and before the captcha has answered
  'typist', 'hasty', 'waiting',
  // accounts.spec.ts: a reader and a contributor who come back to the header's "Entrar" once they are in
  'returner', 'columnist',
] as const;
// editor.spec.ts publishes real posts, which change the index, the feed and the term pages every other spec reads, so it runs in projects of its own
// after all the others have finished (playwright.config.ts): an admin who invites and publishes, the contributor who writes, and a reader
export const editorProjects = ['editor-desktop', 'editor-phone'] as const;
export const editorPeople = [
  'chief', 'writer', 'bystander', 'illustrator', 'passerby',
  // writer.spec.ts: one person per test, because tests run side by side and a new sign-in code replaces the one before it
  'founder', 'drafter', 'rival', 'leaver', 'paster', 'keyboard', 'tidier', 'looker', 'boss', 'mate', 'reviewer', 'author', 'switcher',
] as const;
export const allowlist = [
  ...lightProjects.flatMap((project) => people.map((person) => `${project}-${person}@example.test`)),
  ...editorProjects.flatMap((project) => editorPeople.map((person) => `${project}-${person}@example.test`)),
];

// 'stranger' and 'newcomer' are on no list: the first never gets in, the second only with an invitation
export const address = (info: TestInfo, person: (typeof people)[number] | (typeof editorPeople)[number] | 'stranger' | 'newcomer') => `${info.project.name}-${person}@example.test`;

// A person who writes, ready to: the role, and the byline the desk asks for on a first visit
export const makeWriter = async (email: string, role: 'contributor' | 'editor' | 'admin', name: string) => {
  grantRole(email, role);
  const handle = email.split('@')[0]?.slice(0, 30).replace(/-+$/, '') ?? '';
  await withDb((db) => db.query('insert into authors (id, user_id, handle, display_name) select gen_random_uuid(), id, $2, $3 from users where email = $1 on conflict do nothing', [email, handle, name]));

  return { handle, name };
};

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

const catalogs = { es, en };
type Language = keyof typeof catalogs;

// The sign-in form as a person uses it: the address, then the six digits that come to it
export const requestCode = async (page: Page, to: string, locale: Language = 'es') => {
  const mark = outboxMark();
  const { fields, code } = catalogs[locale].SignIn;
  // Nothing to wait for: what is typed and pressed before the page has its scripts counts too
  await page.getByRole('textbox', { name: fields.email.label }).fill(to);
  await page.getByRole('textbox', { name: fields.email.label }).press('Enter');
  await expect(page.getByRole('textbox', { name: code.digit.replace('{n}', '1') })).toBeVisible();
  return codeOf(await waitForMail(to, mark));
};

export const signInOnThisPage = async (page: Page, to: string, locale: Language = 'es') => {
  const code = await requestCode(page, to, locale);
  await page.getByRole('textbox', { name: catalogs[locale].SignIn.code.digit.replace('{n}', '1') }).pressSequentially(code);
};

export const signIn = async (page: Page, to: string, next?: string) => {
  await page.goto(next ? `/es/blog/entrar?next=${encodeURIComponent(next)}` : '/es/blog/entrar');
  await signInOnThisPage(page, to);
  // Without a next, the role decides: the account page for a reader, the desk for anyone who writes
  await page.waitForURL(next ? `**${next}` : /\/es\/blog\/(cuenta|escritorio)$/);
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

// The desk's writing screen (editor.spec.ts, writer.spec.ts)
// The browser's side of the media origin: the stand-in store's own files (media/ and og/), so what a page shows is what the server wrote
export const serveMedia = async (context: BrowserContext, base: string) =>
  context.route(`${mediaBase}**`, async (route) => {
    const key = new URL(route.request().url()).pathname.slice(1);
    const answer = /^(media|og)\//.test(key) ? await context.request.get(`${base}/blog-static/standin-media/${key}`) : null;
    if (!answer) return route.fulfill({ status: 404 });
    return route.fulfill({ status: answer.status(), headers: answer.headers(), body: await answer.body() });
  });

export const newVisitor = async (browser: Browser, info: TestInfo, base: string) => {
  const context = await browser.newContext({ ...info.project.use, baseURL: base });
  await serveMedia(context, base);

  return { context, page: await context.newPage() };
};

// A phone photo as a phone writes it: sideways, with the place it was taken in its metadata
export const photo = () =>
  sharp({ create: { width: 800, height: 1200, channels: 3, background: { r: 120, g: 140, b: 110 }, noise: { type: 'gaussian', mean: 128, sigma: 40 } } })
    .jpeg({ quality: 88 })
    .withMetadata({ orientation: 6, exif: { IFD0: { Make: 'PixelTest', ImageDescription: 'caption with a name' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '4/1 36/1 0/1', GPSLongitudeRef: 'W', GPSLongitude: '74/1 5/1 0/1' } } })
    .toBuffer();

export const titleOf = (page: Page, locale: Language = 'es') => page.getByRole('textbox', { name: catalogs[locale].Editor.title.label, exact: true });
export const bodyOf = (page: Page, locale: Language = 'es') => page.getByRole('textbox', { name: catalogs[locale].Editor.body.label });
export const primaryOf = (page: Page) => page.getByTestId('primary').filter({ visible: true });
// Only the one on the screen: while React reveals a Suspense boundary the same markup also sits in a hidden container at the end of <body>
export const saved = (page: Page) => expect(page.getByTestId('save-state').filter({ hasText: /./, visible: true })).toHaveAttribute('data-state', 'saved', { timeout: 15_000 });

// A file let go over an element, as the browser hands it: the picker's own dialog is not involved
export const dropFile = async (target: Locator, file: { name: string; mimeType: string; buffer: Buffer }) => {
  const transfer = await target.page().evaluateHandle(
    ({ name, mimeType, base64 }) => {
      const data = new DataTransfer();
      data.items.add(new File([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))], name, { type: mimeType }));
      return data;
    },
    { name: file.name, mimeType: file.mimeType, base64: file.buffer.toString('base64') },
  );
  const box = await target.boundingBox();
  const at = { clientX: (box?.x ?? 0) + (box?.width ?? 0) / 2, clientY: (box?.y ?? 0) + Math.min(20, (box?.height ?? 0) / 2) };
  await target.dispatchEvent('dragover', { dataTransfer: transfer, ...at });
  await target.dispatchEvent('drop', { dataTransfer: transfer, ...at });
};

// How many times a person presses something: the measure the redesign is held to
export const countingClicks = () => {
  let clicks = 0;

  return { click: async (target: Locator) => ((clicks += 1), await target.click()), count: () => clicks };
};

// The app behind a line that stops for a second in the middle of one page: right before `cut` arrives
export const slowLine = async (path: string, cut: string) => {
  const line = createServer((request, response) => {
    void fetch(`${origin}${request.url}`, { headers: { accept: request.headers.accept ?? '*/*' } }).then(async (answer) => {
      const body = Buffer.from(await answer.arrayBuffer());
      const at = request.url === path ? body.indexOf(cut) : -1;
      response.writeHead(answer.status, { 'content-type': answer.headers.get('content-type') ?? '' });
      if (at < 0) return response.end(body);
      response.write(body.subarray(0, at));

      return setTimeout(() => response.end(body.subarray(at)), 1000);
    });
  });
  await new Promise<void>((ready) => line.listen(0, ready));

  return { line, base: `http://localhost:${(line.address() as AddressInfo).port}` };
};

type Rect = { x: number; y: number; width: number; height: number };
type LayoutShift = PerformanceEntry & { value: number; hadRecentInput: boolean; sources: { node: Node | null; previousRect: Rect; currentRect: Rect }[] };
type Shift = { value: number; at: number; moved: string[] };

// What moves without anyone asking (only Chromium says it): the total, and when, what, from where and to where, for the message of a test that fails
export const watchShifts = async (page: Page) => {
  await page.addInitScript(() => {
    const shifts: Shift[] = [];
    Object.assign(window, { shifts });
    const box = ({ x, y, width, height }: Rect) => `[${[x, y, width, height].map(Math.round).join(' ')}]`;
    const name = (node: Node | null) => (node instanceof Element ? `${node.localName}.${node.classList[0] ?? ''}` : (node?.nodeName ?? 'gone'));
    const text = (node: Node | null) => (node?.textContent ?? '').trim().slice(0, 30);
    new PerformanceObserver((list) =>
      (list.getEntries() as LayoutShift[])
        .filter(({ hadRecentInput }) => !hadRecentInput)
        .forEach(({ value, startTime, sources }) =>
          shifts.push({ value, at: Math.round(startTime), moved: sources.map(({ node, previousRect, currentRect }) => `${name(node)} "${text(node)}" ${box(previousRect)} > ${box(currentRect)}`) }),
        ),
    ).observe({ type: 'layout-shift', buffered: true });
  });

  return async () => {
    const shifts = await page.evaluate(() => (window as unknown as { shifts: Shift[] }).shifts);

    return {
      total: shifts.reduce((sum, { value }) => sum + value, 0),
      said: ['what moved, [x y width height]:', ...shifts.map(({ value, at, moved }) => `${value.toFixed(4)} at ${at} ms\n  ${moved.join('\n  ')}`)].join('\n'),
    };
  };
};
