import type { Locale, Messages } from 'next-intl';
import en from '../../messages/en.json';
import es from '../../messages/es.json';
import { routing } from './routing';

export type Href = keyof typeof routing.pathnames;

// The namespace each route renders. A route exists only in the locales whose messages have that namespace
const namespaces: Record<Href, keyof Messages> = {
  '/blog': 'BlogIndex',
  '/blog/page/[page]': 'BlogIndex',
  '/blog/[slug]': 'Post',
  '/blog/[slug]/page/[page]': 'Author',
  '/blog/topic/[slug]': 'Term',
  '/blog/topic/[slug]/page/[page]': 'Term',
  '/blog/territory/[slug]': 'Term',
  '/blog/territory/[slug]/page/[page]': 'Term',
  '/blog/sign-in': 'SignIn',
  '/blog/account': 'Account',
  '/blog/invite/[token]': 'Invite',
  '/blog/desk': 'Desk',
  '/blog/desk/labels': 'Labels',
  '/blog/desk/team': 'Team',
  '/blog/desk/[id]/illustrations': 'Illustrations',
  '/blog/desk/new': 'Editor',
  '/blog/desk/[id]': 'Editor',
  '/blog/desk/[id]/preview': 'Editor',
};

const catalogs: Record<Locale, object> = { es, en };

export const localesWith = (namespace: keyof Messages, messages = catalogs) =>
  routing.locales.filter((locale) => namespace in messages[locale]);

export const localesFor = (href: Href) => localesWith(namespaces[href]);
