import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

// Netlify sets CONTEXT only while building, so the deploy context is checked here: the production site must never answer with a stand-in
// adapter (fake mail, captcha, storage or illustrations). Every *_ADAPTER variable is checked, so a new adapter is covered by its name
const context = process.env.CONTEXT;
const standIns = Object.entries(process.env)
  .filter(([name, value]) => name.endsWith('_ADAPTER') && value === 'stand-in')
  .map(([name]) => name);
if (context === 'production' && standIns.length > 0) {
  throw new Error(`Production builds refuse the stand-in adapters: set ${standIns.join(', ')} to a live adapter (Netlify, Production context).`);
}

// The site's own address: production answers on URL, the primary domain; a deploy preview or branch deploy on DEPLOY_PRIME_URL, where its new
// files exist. Netlify Functions see only URL at runtime, so the choice is inlined at build for every server bundle; a local build has neither
const preview = context === 'deploy-preview' || context === 'branch-deploy';
const siteUrl = (preview && process.env.DEPLOY_PRIME_URL) || process.env.URL;

// Until launch every response says noindex. Fail closed: only the exact value 'on' lifts it. It is read here, at build, because the proxy may
// import only i18n and src/ reads process.env through shared/env.ts alone; a catch-all header rule also covers prerendered pages, route
// handlers and assets, and next-intl's rewrites to English folder names do not change which rule matches. Flipping BLOG_INDEXING needs a rebuild
const indexing = process.env.BLOG_INDEXING === 'on';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

const nextConfig: NextConfig = {
  // Reads are cached with 'use cache' and tagged; publishing invalidates tags and never deploys
  cacheComponents: true,
  // Required beside cacheComponents (an unset value logs a warning): one App Shell per route instead of one prefetch per link
  partialPrefetching: true,
  // The landing rewrites /es/blog/*, /blog-static/* and /api/auth/* to this site, so its own /_next/ never collides with ours
  assetPrefix: '/blog-static',
  // The same for the image optimizer, which assetPrefix does not move: next/image would ask the landing for /_next/image (docs/runbooks/blog-infra.md)
  images: { path: '/blog-static/_next/image' },
  env: {
    // Next skips an undefined value, so src/shared/env.ts then reads the runtime environment and falls back to localhost
    SITE_URL: siteUrl,
  },
  headers: async () => [
    // The invitation's token is in its path: the page sends no Referer, so Turnstile's script and any link on it never learn the token
    { source: '/:locale/blog/invitacion/:token', headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }] },
    ...(indexing ? [] : [{ source: '/:path*', headers: [{ key: 'X-Robots-Tag', value: 'noindex' }] }]),
  ],
  experimental: { agentFeedback: false },
};

export default withNextIntl(nextConfig);
