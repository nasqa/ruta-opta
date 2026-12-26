import type { Locale } from 'next-intl';
import { contentLocale, routing } from './routing';
import { specificity } from './rewrites';

// Every name a page's address may have: its folder, and the public path of each language. A static name comes before a parameter: /blog/desk is no post
const pages = Object.entries(routing.pathnames)
  .flatMap(([internal, external]) => [...new Set([internal, ...(typeof external === 'string' ? [external] : Object.values(external))])].map((template) => ({ template, internal, external })))
  .sort((a, b) => specificity(a.template).localeCompare(specificity(b.template)));

const isParam = (segment: string) => segment.startsWith('[');
const valuesOf = (template: string, path: string) => {
  const [names, segments] = [template.split('/'), path.split('/')];
  if (names.length !== segments.length || !names.every((name, index) => isParam(name) || name === segments[index])) return null;

  return Object.fromEntries(names.flatMap((name, index) => (isParam(name) ? [[name, segments[index]]] : [])));
};

const isAddress = (value: string | null) => value !== null && routing.locales.some((locale) => value.startsWith(`/${locale}/`));

const translated = (address: string, locale: Locale): string | null => {
  const [pathname = '', query] = address.split('?');
  const path = `/${pathname.replace(/%40/g, '@').split('/').slice(2).join('/')}`;
  const search = query === undefined ? '' : `?${withNext(query, locale)}`;
  for (const { template, internal, external } of pages) {
    const values = valuesOf(template, path);
    if (!values) continue;
    if (internal === '/blog/[slug]' && !values['[slug]']?.startsWith('@') && locale !== contentLocale) return null;
    const target = typeof external === 'string' ? external : external[locale];

    return `/${locale}${target.replace(/\[\w+\]/g, (name) => values[name] ?? name)}${search}`;
  }

  return `/${locale}${path === '/' ? '' : path}${search}`;
};

// The address to go to after signing in changes with the page, unless it is a post's
function withNext(query: string, locale: Locale) {
  const params = new URLSearchParams(query);
  const next = params.get('next');
  if (!next || !isAddress(next)) return query;
  params.set('next', translated(next, locale) ?? next);

  return params.toString();
}

// The same page in `locale`, for the language switch. It takes the public address and the folder's too, because a page drawn at build time knows only the second:
// both give one answer, so the server and the browser draw the same link. A post is written in one language: its switch goes to the other blog
export const inLanguage = (address: string, locale: Locale) => translated(address, locale) ?? `/${locale}/blog`;
