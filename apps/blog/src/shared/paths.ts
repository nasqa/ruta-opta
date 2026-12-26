import type { Locale } from 'next-intl';
import { getPathname } from '@/i18n/navigation';
import { contentLocale } from '@/i18n/routing';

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
  // Accounts: the sign-in page takes the same-origin path to come back to (a validated path, see modules/accounts)
  signIn: (locale: Locale, next?: string) => {
    const path = getPathname({ locale, href: '/blog/sign-in' });
    return next ? `${path}?next=${encodeURIComponent(next)}` : path;
  },
  account: (locale: Locale) => getPathname({ locale, href: '/blog/account' }),
  invite: (locale: Locale, token: string) => getPathname({ locale, href: { pathname: '/blog/invite/[token]', params: { token } } }),
  desk: (locale: Locale) => getPathname({ locale, href: '/blog/desk' }),
  deskLabels: (locale: Locale) => getPathname({ locale, href: '/blog/desk/labels' }),
  deskTeam: (locale: Locale) => getPathname({ locale, href: '/blog/desk/team' }),
  deskIllustrations: (locale: Locale, postId: string) => getPathname({ locale, href: { pathname: '/blog/desk/[id]/illustrations', params: { id: postId } } }),
  deskNew: (locale: Locale) => getPathname({ locale, href: '/blog/desk/new' }),
  deskPost: (locale: Locale, id: string) => getPathname({ locale, href: { pathname: '/blog/desk/[id]', params: { id } } }),
  deskPreview: (locale: Locale, id: string) => getPathname({ locale, href: { pathname: '/blog/desk/[id]/preview', params: { id } } }),
  // The landing's home and privacy policy, at the same host once the blog is mounted under it
  landingHome: (locale: Locale) => `/${locale}`,
  privacy: (locale: Locale) => ({ es: '/es/privacidad', en: '/en/privacy' })[locale],
  // Two private pictures: files, not pages, so each has one address whatever the language of the page that shows it.
  // The private preview of an illustration candidate: a route handler under the post's desk folder. It ends in .webp so the proxy leaves it alone (no
  // Spanish name to map), and its path is the folder's own, under /es/blog/, which the landing rewrites to this app
  illustrationPreview: (postId: string, generationId: string) => `${index(contentLocale)}/desk/${postId}/illustrations/preview/${generationId}.webp`,
  // The private view of an upload while its post is not published: a route handler under the post's desk folder, named for the variant
  // (previewFile in media-variants.ts). It ends in .webp or .jpg for the same reason
  deskMedia: (postId: string, file: string) => `${index(contentLocale)}/desk/${postId}/media/${file}`,
  // Route handlers, not pages: they are not in routing.pathnames and have no localized name
  feed: (locale: Locale) => `${index(locale)}/feed.xml`,
  sitemap: (locale: Locale) => `${index(locale)}/sitemap.xml`,
};
