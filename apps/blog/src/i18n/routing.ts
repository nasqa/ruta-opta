import { defineRouting } from 'next-intl/routing';

// Folders under app/[locale]/blog are English; the external paths are Spanish. A page is registered here and in coverage.ts
export const routing = defineRouting({
  locales: ['es'],
  defaultLocale: 'es',
  localePrefix: 'always',
  // One locale: nothing to negotiate, and no NEXT_LOCALE cookie, so a reader gets no cookie from the blog
  localeDetection: false,
  localeCookie: false,
  // Each page declares its hreflang alternates in its metadata; the proxy's Link header would duplicate them
  alternateLinks: false,
  pathnames: {
    '/blog': '/blog',
    '/blog/page/[page]': { es: '/blog/pagina/[page]' },
    // One segment: a post slug, or an author when it starts with @ (decided in the page)
    '/blog/[slug]': '/blog/[slug]',
    '/blog/[slug]/page/[page]': { es: '/blog/[slug]/pagina/[page]' },
    '/blog/topic/[slug]': { es: '/blog/tema/[slug]' },
    '/blog/topic/[slug]/page/[page]': { es: '/blog/tema/[slug]/pagina/[page]' },
    '/blog/territory/[slug]': { es: '/blog/territorio/[slug]' },
    '/blog/territory/[slug]/page/[page]': { es: '/blog/territorio/[slug]/pagina/[page]' },
    '/blog/sign-in': { es: '/blog/entrar' },
    '/blog/account': { es: '/blog/cuenta' },
    '/blog/invite/[token]': { es: '/blog/invitacion/[token]' },
    '/blog/desk': { es: '/blog/escritorio' },
    '/blog/desk/team': { es: '/blog/escritorio/equipo' },
    '/blog/desk/[id]/illustrations': { es: '/blog/escritorio/[id]/ilustraciones' },
    '/blog/desk/new': { es: '/blog/escritorio/nuevo' },
    '/blog/desk/[id]': { es: '/blog/escritorio/[id]' },
    '/blog/desk/[id]/preview': { es: '/blog/escritorio/[id]/vista-previa' },
  },
});
