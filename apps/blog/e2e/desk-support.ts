import { createHmac, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page, type TestInfo } from '@playwright/test';
import es from '../messages/es.json';
import { bodyOf, makeWriter, withDb } from './support';

// What the specs of the writing screen share: a post put straight in the database, and a session made without a code

export const paragraph = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
export const postOf = async (title: string) => (await withDb((db) => db.query('select id, status, body, summary, draft_taxonomy, deleted_at from posts where title = $1', [title]))).rows[0];

export const addPost = async (email: string, title: string, body: object[] = [paragraph('Un texto de prueba.')]) => {
  const id = randomUUID();
  await withDb((db) =>
    db.query("insert into posts (id, title, body, created_by_id, draft_taxonomy) select $1, $2, $3, u.id, jsonb_build_object('authorIds', jsonb_build_array(a.id::text), 'termIds', '[]'::jsonb, 'primaryTopicId', null) from users u join authors a on a.user_id = u.id where u.email = $4", [
      id,
      title,
      JSON.stringify({ type: 'doc', content: body }),
      email,
    ]),
  );

  return id;
};

// Someone who signs in in more than one test, or in none. Better Auth's cookie is the token and its HMAC with the run's secret, which .env.example publishes
const sessionCookie = (token: string, url: string) => {
  const secret = /^BETTER_AUTH_SECRET=(.*)$/m.exec(readFileSync(join(__dirname, '..', '.env.example'), 'utf8'))?.[1] ?? '';

  return { name: 'ruta-opta.session_token', value: encodeURIComponent(`${token}.${createHmac('sha256', secret).update(token).digest('base64')}`), url };
};
export const enterAs = async (page: Page, email: string, base: string) => {
  const token = randomUUID();
  await withDb((db) => db.query("insert into sessions (id, token, user_id, expires_at) select gen_random_uuid(), $2, id, now() + interval '1 hour' from users where email = $1", [email, token]));
  await page.context().addCookies([sessionCookie(token, base)]);
};

// A writer of this test alone, on the screen of a post that says `body`
export const openPost = async (page: Page, info: TestInfo, base: string | undefined, name: string, body?: object[], role: 'contributor' | 'editor' | 'admin' = 'contributor') => {
  // Its own in each repeat too: a post is found again by its title
  const own = `${name}-${info.repeatEachIndex}-${info.retry}`;
  const email = `${info.project.name}-${own}@example.test`;
  const title = `${own} ${info.project.name}`;
  await makeWriter(email, role, 'Persona de Prueba');
  const id = await addPost(email, title, body);
  await enterAs(page, email, base ?? '');
  await page.goto(`/es/blog/escritorio/${id}`);
  await expect(bodyOf(page)).toBeVisible();

  return { id, title, email };
};

// The caret at the end of the block that holds these words, set in the DOM: the End key does not move it on macOS
export const caretAfter = async (page: Page, words: string) => {
  const block = bodyOf(page).getByText(words, { exact: false }).last();
  await block.click();
  await block.evaluate((element) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    let end: Text | null = null;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) end = node as Text;
    if (end) window.getSelection()?.collapse(end, end.length);
  });
};

// An entry of the bar's "…": a menu on a desktop, a sheet on a phone
export const fromMore = async (page: Page, name: string) => {
  await page.getByRole('button', { name: es.Editor.actions.more }).click();
  // Open and still: a click that is tried again while the menu grows scrolls the page, and the menu leaves with its row.
  // Only what runs on time: the bar's edge follows the scroll and never finishes
  await expect(page.getByRole('menuitem', { name }).or(page.getByRole('dialog').getByRole('button', { name })).first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.getAnimations().filter((animation) => animation.timeline === document.timeline && animation.playState !== 'finished').length)).toBe(0);
  await page.getByRole('menuitem', { name }).or(page.getByRole('dialog').getByRole('button', { name })).first().click();
  // The menu or the sheet itself is gone before anything is asked of what it opened
  await expect(page.getByRole('menu').or(page.getByRole('dialog', { name: es.Editor.actions.more }))).toHaveCount(0);
};
// A button of its own where there is room for the panel beside the text
export const openProperties = async (page: Page) => {
  const button = page.getByRole('button', { name: es.Editor.actions.properties });
  await expect(page.getByRole('button', { name: es.Editor.actions.more })).toBeVisible();
  if (await button.isVisible()) return button.click();
  await fromMore(page, es.Editor.actions.properties);
};
// In the review bar: a button where there is room, an entry of its "…" where there is not
export const sendBack = async (page: Page) => {
  const button = page.getByRole('button', { name: es.Editor.review.return, exact: true });
  await expect(page.getByRole('button', { name: es.Editor.actions.publish, exact: true })).toBeVisible();
  if (await button.isVisible()) return button.click();
  await fromMore(page, es.Editor.review.return);
};
// The words of a block's actions name the block
export const blockLabel = (action: 'moveUp' | 'moveDown' | 'duplicate' | 'delete', what: keyof typeof es.Editor.block.what) => es.Editor.block[action].replace('{what}', es.Editor.block.what[what]);
// The phone's "Añadir" sheet
export const addFromSheet = async (page: Page, name: string) => {
  await page.locator('[data-tool="add"]').click();
  await page.getByRole('dialog', { name: es.Editor.tools.add }).getByRole('button', { name, exact: true }).click();
};

type Saved = { type: string; attrs?: Record<string, unknown>; content?: Saved[]; text?: string; marks?: { type: string; attrs?: Record<string, unknown> }[] };
// The stored text as a short outline, one entry per block: `h2 Título`, `ul(uno, dos)`, `image`. It is read from the database, so it passed the server's validator
export const outline = (node: Saved): string => {
  const inside = (node.content ?? []).map(outline);
  const words = inside.join('');
  if (node.type === 'text') return (node.marks ?? []).reduce((text, mark) => `<${mark.type}>${text}</${mark.type}>`, node.text ?? '');
  if (node.type === 'paragraph') return words;
  if (node.type === 'heading') return `h${String(node.attrs?.level)} ${words}`;
  if (node.type === 'tableRow') return (node.content ?? []).map((cell) => `${cell.type === 'tableHeader' ? '#' : ''}${(cell.content ?? []).map(outline).join('¶')}`).join(' | ');
  const short: Record<string, string> = { bulletList: 'ul', orderedList: 'ol', blockquote: 'quote', callout: 'callout', taskList: 'tasks' };

  return inside.length > 0 && !['listItem', 'taskItem'].includes(node.type) ? `${short[node.type] ?? node.type}(${inside.join(', ')})` : node.type === 'listItem' ? inside.join(' ') : node.type === 'taskItem' ? `${node.attrs?.checked ? '☑' : '☐'} ${inside.join(' ')}` : node.type;
};
// The text as it ends up stored. "Guardado" may still be about the change before, so what is waited for is the text itself
export const expectOutline = (title: string, wanted: string[]) =>
  expect
    .poll(async () => {
      const texts = (((await postOf(title))?.body as Saved | undefined)?.content ?? []).map(outline);

      // The empty line the editor keeps at the end is not the writer's
      return texts.at(-1) === '' ? texts.slice(0, -1) : texts;
    })
    .toEqual(wanted);

// "Tu entrada está publicada", read and closed: the writer stays in the editor
export const closePublished = async (page: Page) => {
  const done = page.getByRole('dialog', { name: es.Editor.publish.done.title });
  await expect(done.getByRole('link', { name: es.Editor.publish.done.view })).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press('Escape');
  await expect(done).toHaveCount(0);
};

// The badge on a picture opens the field of its description: the cover's, or the first photo of the text without one
export const describe = async (page: Page, what: 'cover' | 'photo', text: string) => {
  const badge = page.locator(`[data-missing="${what}"]`).first();
  await expect(badge).toBeVisible({ timeout: 30_000 });
  await badge.click();
  const field = page.getByRole('textbox', { name: es.Editor[what].alt });
  await expect(field).toBeFocused();
  await field.fill(text);
};

// An entry of the "…" of a post in the desk's list
export const fromRow = async (page: Page, title: string, name: string) => {
  const more = es.Desk.more.replace('{title}', title);
  const entry = page.getByRole('menuitem', { name }).or(page.getByRole('dialog').getByRole('button', { name })).first();
  await page.getByRole('button', { name: more, exact: true }).click();
  // Open and still, as in `fromMore`. The menu does not close by itself (left open after a reload, a scroll, a wheel and a resize, it stayed): a click that is tried
  // again while it grows is what loses it
  await expect(entry).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.getAnimations().filter((animation) => animation.timeline === document.timeline && animation.playState !== 'finished').length)).toBe(0);
  await entry.click();
  await expect(page.getByRole('menu').or(page.getByRole('dialog', { name: more }))).toHaveCount(0);
};
