import type { MetadataRoute } from 'next';
import { siteUrl } from '@/shared/env';

// Nothing is disallowed: a disallow would stop crawlers from seeing the noindex on the transactional pages. The blog is another app under this
// host (netlify.toml rewrites /es/blog/* to it) and keeps its own sitemap; a crawler reads robots.txt only here
const robots = (): MetadataRoute.Robots => ({
  rules: { userAgent: '*', allow: '/' },
  sitemap: ['/sitemap.xml', '/es/blog/sitemap.xml'].map((path) => new URL(path, siteUrl).href),
});

export default robots;
