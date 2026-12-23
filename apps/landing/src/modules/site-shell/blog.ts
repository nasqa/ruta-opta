// The blog is another app that Netlify rewrites into this site (tests/blog-mount.test.mjs): /es/blog is no route here, so it stays out of
// routing.pathnames and its links are plain anchors. A next-intl Link would route inside this app and answer 404
export const blogHref = '/es/blog';
