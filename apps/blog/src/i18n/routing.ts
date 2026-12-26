import { defineRouting } from 'next-intl/routing';

// Folders under app/[locale]/blog are English, and so are the English addresses: the folder's own name. The Spanish ones are external paths. A page is registered
// here and in coverage.ts
export const routing = defineRouting({
  locales: ['es', 'en'],
  defaultLocale: 'es',
  localePrefix: 'always',
  // The address carries the language: nothing to negotiate, and no NEXT_LOCALE cookie, so a reader gets no cookie from the blog
  localeDetection: false,
  localeCookie: false,
  // Each page declares its hreflang alternates in its metadata; the proxy's Link header would duplicate them
  alternateLinks: false,
  pathnames: {
    '/blog': '/blog',
    '/blog/page/[page]': { es: '/blog/pagina/[page]', en: '/blog/page/[page]' },
    // One segment: a post slug, or an author when it starts with @ (decided in the page)
    '/blog/[slug]': '/blog/[slug]',
    '/blog/[slug]/page/[page]': { es: '/blog/[slug]/pagina/[page]', en: '/blog/[slug]/page/[page]' },
    '/blog/topic/[slug]': { es: '/blog/tema/[slug]', en: '/blog/topic/[slug]' },
    '/blog/topic/[slug]/page/[page]': { es: '/blog/tema/[slug]/pagina/[page]', en: '/blog/topic/[slug]/page/[page]' },
    '/blog/territory/[slug]': { es: '/blog/territorio/[slug]', en: '/blog/territory/[slug]' },
    '/blog/territory/[slug]/page/[page]': { es: '/blog/territorio/[slug]/pagina/[page]', en: '/blog/territory/[slug]/page/[page]' },
    '/blog/sign-in': { es: '/blog/entrar', en: '/blog/sign-in' },
    '/blog/account': { es: '/blog/cuenta', en: '/blog/account' },
    '/blog/invite/[token]': { es: '/blog/invitacion/[token]', en: '/blog/invite/[token]' },
    '/blog/desk': { es: '/blog/escritorio', en: '/blog/desk' },
    '/blog/desk/labels': { es: '/blog/escritorio/etiquetas', en: '/blog/desk/labels' },
    '/blog/desk/team': { es: '/blog/escritorio/equipo', en: '/blog/desk/team' },
    '/blog/desk/[id]/illustrations': { es: '/blog/escritorio/[id]/ilustraciones', en: '/blog/desk/[id]/illustrations' },
    '/blog/desk/new': { es: '/blog/escritorio/nuevo', en: '/blog/desk/new' },
    '/blog/desk/[id]': { es: '/blog/escritorio/[id]', en: '/blog/desk/[id]' },
    '/blog/desk/[id]/preview': { es: '/blog/escritorio/[id]/vista-previa', en: '/blog/desk/[id]/preview' },
  },
});

// The language posts, topics and territories are written in (posts.locale): the interface speaks two and the content one. An English page shows it and says so
export const contentLocale: (typeof routing.locales)[number] = 'es';
