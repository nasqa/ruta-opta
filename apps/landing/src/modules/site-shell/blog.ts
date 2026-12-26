import type { Locale } from 'next-intl';

// The blog is another app that Netlify rewrites into this site (tests/blog-mount.test.mjs): /es/blog and /en/blog are no routes here, so they stay out of
// routing.pathnames and its links are plain anchors. A next-intl Link would route inside this app and answer 404
export const blogHref = (locale: Locale) => `/${locale}/blog`;
