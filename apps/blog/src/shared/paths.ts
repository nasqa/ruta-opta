import type { Locale } from 'next-intl';
import { getPathname } from '@/i18n/navigation';

// The one place that builds a blog URL: pages, links, sitemap, feed and metadata all come through here, so a change of shape (for example the
// author page moving from /@handle to /autor/handle) is one edit. Never prepend a locale or join a path by hand elsewhere
const index = (locale: Locale) => getPathname({ locale, href: '/blog' });

// Page 1 is the list's own address: /pagina/1 would be a second URL for the same content
const paged = (page: number) => page > 1;

export const paths = {
  index,
  indexPage: (locale: Locale, page: number) => (paged(page) ? getPathname({ locale, href: { pathname: '/blog/page/[page]', params: { page } } }) : index(locale)),
  post: (locale: Locale, slug: string) => getPathname({ locale, href: { pathname: '/blog/[slug]', params: { slug } } }),
  // A handle is ASCII (slugPattern), so the @ goes out as it is: /es/blog/@ana
  author: (locale: Locale, handle: string) => getPathname({ locale, href: { pathname: '/blog/[slug]', params: { slug: `@${handle}` } } }),
  authorPage: (locale: Locale, handle: string, page: number) =>
    paged(page)
      ? getPathname({ locale, href: { pathname: '/blog/[slug]/page/[page]', params: { slug: `@${handle}`, page } } })
      : paths.author(locale, handle),
  topic: (locale: Locale, slug: string, page = 1) =>
    paged(page)
      ? getPathname({ locale, href: { pathname: '/blog/topic/[slug]/page/[page]', params: { slug, page } } })
      : getPathname({ locale, href: { pathname: '/blog/topic/[slug]', params: { slug } } }),
  territory: (locale: Locale, slug: string, page = 1) =>
    paged(page)
      ? getPathname({ locale, href: { pathname: '/blog/territory/[slug]/page/[page]', params: { slug, page } } })
      : getPathname({ locale, href: { pathname: '/blog/territory/[slug]', params: { slug } } }),
  // Route handlers, not pages: they are not in routing.pathnames and have no localized name
  feed: (locale: Locale) => `${index(locale)}/feed.xml`,
  sitemap: (locale: Locale) => `${index(locale)}/sitemap.xml`,
};
