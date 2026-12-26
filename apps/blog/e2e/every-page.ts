import { randomUUID } from 'node:crypto';
import { globSync } from 'node:fs';
import { join, sep } from 'node:path';
import type { Locator, Page, TestInfo } from '@playwright/test';
import en from '../messages/en.json';
import es from '../messages/es.json';
import { addPost } from './desk-support';
import { bodyOf, fixtures, grantRole, makeWriter, withDb } from './support';

// Every page of the blog, in a language, for the specs that hold something about all of them. The pages are the page.tsx files themselves: a new one that this table does
// not visit fails theme-everywhere.spec.ts. The addresses are written here, not asked of the code that is tested
export const catalogs = { es, en };
export type Language = keyof typeof catalogs;
export const words = {
  es: { page: 'pagina', topic: 'tema', territory: 'territorio', signIn: 'entrar', account: 'cuenta', invite: 'invitacion', desk: 'escritorio', labels: 'etiquetas', team: 'equipo', new: 'nuevo', preview: 'vista-previa', illustrations: 'ilustraciones' },
  en: { page: 'page', topic: 'topic', territory: 'territory', signIn: 'sign-in', account: 'account', invite: 'invite', desk: 'desk', labels: 'labels', team: 'team', new: 'new', preview: 'preview', illustrations: 'illustrations' },
};

export type Made = { own: string; sent: string };
export type Visit = { at: (made: Made) => string; as?: 'writer' | 'editor' | 'nameless'; shows: (page: Page) => Locator; bar?: true };

const heading = (name?: string) => (page: Page) => page.getByRole('heading', { level: 1, name }).filter({ visible: true });
export const visitsIn = (locale: Language): Record<string, Visit[]> => {
  const [t, w] = [catalogs[locale], words[locale]];
  const desk = `/${locale}/blog/${w.desk}`;
  const nowhere = heading(t.NotFound.title);
  const asks = heading(t.Byline.question);

  return {
    '[...rest]': [{ at: () => `/${locale}/nothing-here`, shows: nowhere }],
    blog: [{ at: () => `/${locale}/blog`, shows: heading() }],
    'blog/page/[page]': [{ at: () => `/${locale}/blog/${w.page}/2`, shows: heading() }],
    'blog/[slug]': [
      { at: () => `/${locale}/blog/${fixtures.posts.cover}`, shows: heading() },
      { at: () => `/${locale}/blog/@${fixtures.authors.lena}`, shows: heading() },
      { at: () => `/${locale}/blog/a-post-nobody-wrote`, shows: nowhere },
    ],
    'blog/[slug]/page/[page]': [{ at: () => `/${locale}/blog/@${fixtures.authors.lena}/${w.page}/2`, shows: heading() }],
    'blog/topic/[slug]': [{ at: () => `/${locale}/blog/${w.topic}/${fixtures.topics.learning}`, shows: heading() }],
    'blog/topic/[slug]/page/[page]': [{ at: () => `/${locale}/blog/${w.topic}/${fixtures.topics.learning}/${w.page}/2`, shows: heading() }],
    'blog/territory/[slug]': [{ at: () => `/${locale}/blog/${w.territory}/${fixtures.territories.quindio}`, shows: heading() }],
    'blog/territory/[slug]/page/[page]': [{ at: () => `/${locale}/blog/${w.territory}/${fixtures.territories.quindio}/${w.page}/2`, shows: heading() }],
    'blog/sign-in': [{ at: () => `/${locale}/blog/${w.signIn}`, shows: heading() }],
    'blog/account': [{ as: 'writer', at: () => `/${locale}/blog/${w.account}`, shows: heading() }],
    'blog/invite/[token]': [{ at: () => `/${locale}/blog/${w.invite}/not-an-invitation`, shows: heading() }],
    '(desk)/blog/desk/(list)': [
      { as: 'writer', at: () => desk, shows: (page) => page.getByRole('searchbox', { name: t.Desk.search }).or(page.getByRole('textbox', { name: t.Desk.search })).first() },
      { as: 'nameless', at: () => desk, shows: asks },
    ],
    '(desk)/blog/desk/(list)/labels': [
      { as: 'editor', at: () => `${desk}/${w.labels}`, shows: heading(t.Labels.title) },
      { as: 'writer', at: () => `${desk}/${w.labels}`, shows: nowhere },
    ],
    '(desk)/blog/desk/(list)/team': [
      { as: 'editor', at: () => `${desk}/${w.team}`, shows: heading(t.Team.title) },
      { as: 'writer', at: () => `${desk}/${w.team}`, shows: nowhere },
    ],
    '(desk)/blog/desk/new': [
      { as: 'writer', at: () => `${desk}/${w.new}`, shows: (page) => bodyOf(page, locale), bar: true },
      { as: 'nameless', at: () => `${desk}/${w.new}`, shows: asks },
    ],
    '(desk)/blog/desk/[id]': [
      { as: 'writer', at: ({ own }) => `${desk}/${own}`, shows: (page) => bodyOf(page, locale), bar: true },
      { as: 'editor', at: ({ sent }) => `${desk}/${sent}`, shows: (page) => page.getByRole('button', { name: t.Editor.actions.publish, exact: true }), bar: true },
      { as: 'nameless', at: ({ own }) => `${desk}/${own}`, shows: asks },
      { as: 'writer', at: () => `${desk}/${randomUUID()}`, shows: nowhere },
    ],
    '(desk)/blog/desk/[id]/preview': [{ as: 'writer', at: ({ own }) => `${desk}/${own}/${w.preview}`, shows: (page) => page.getByRole('link', { name: t.Editor.preview.back }) }],
    '(desk)/blog/desk/[id]/illustrations': [{ as: 'writer', at: ({ own }) => `${desk}/${own}/${w.illustrations}`, shows: heading(t.Illustrations.pageTitle) }],
  };
};

const root = join(__dirname, '..', 'src', 'app', '[locale]');
export const pageFiles = globSync('**/page.tsx', { cwd: root }).map((file) => file.split(sep).slice(0, -1).join('/'));

// The people and the posts the table asks for
export const make = async (page: Page, info: TestInfo): Promise<Made & Record<'writer' | 'editor' | 'nameless', string>> => {
  // What tells them apart comes first: makeWriter cuts a handle at 30 signs
  const emailOf = (who: string) => `${info.retry}-${info.repeatEachIndex}-${who}-${info.project.name}@example.test`;
  const [writer, editor, nameless] = [emailOf('writer'), emailOf('editor'), emailOf('nameless')];
  await makeWriter(writer, 'contributor', 'Persona de Prueba');
  await makeWriter(editor, 'editor', 'Otra Persona');
  grantRole(nameless, 'contributor');
  const own = await addPost(writer, `Everywhere ${info.project.name}`);
  const sent = await addPost(writer, `Everywhere sent ${info.project.name}`);
  await withDb(async (db) => {
    await db.query("update posts set status = 'in_review' where id = $1", [sent]);
    await db.query("insert into post_revisions (id, post_id, kind, title, summary, body, format, taxonomy) select gen_random_uuid(), id, 'submitted', title, summary, body, format, draft_taxonomy from posts where id = $1", [sent]);
  });

  return { writer, editor, nameless, own, sent };
};
