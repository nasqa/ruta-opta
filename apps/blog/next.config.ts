import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';
import { localizedRewrites } from './src/i18n/rewrites';

// Netlify sets CONTEXT only while building, so the deploy context is checked here, and inlined below (BLOG_DEPLOY_CONTEXT) so that src/shared/env.ts
// can check it again when the function boots: the production site must never answer with a stand-in adapter (fake mail, captcha, storage or
// illustrations), with the rate limit off or with the secret that is public in .env.example. Every *_ADAPTER variable is checked, so a new
// adapter is covered by its name
const context = process.env.CONTEXT;
// The one stand-in production may run: the art director's is a deterministic function that calls no service and reads no secret, and it runs
// only when ILLUSTRATION_ADAPTER is live (the use cases refuse otherwise), which is guarded like the rest. Its only value is the stand-in, so
// refusing it would make the guard impossible to pass. Remove it from this set the day a real art director exists (env.ts keeps the same set)
const callsNothing = new Set(['ART_DIRECTOR_ADAPTER']);
const standIns = Object.entries(process.env)
  .filter(([name, value]) => name.endsWith('_ADAPTER') && value === 'stand-in' && !callsNothing.has(name))
  .map(([name]) => name);
if (context === 'production' && standIns.length > 0) {
  throw new Error(`Production builds refuse the stand-in adapters: set ${standIns.join(', ')} to a live adapter (Netlify, Production context).`);
}
if (context === 'production' && process.env.AUTH_RATE_LIMIT === 'off') {
  throw new Error('Production builds refuse AUTH_RATE_LIMIT=off: unset it (Netlify, Production context).');
}

// The site's own address, which canonical links, the sitemap, the feed, Open Graph URLs, Better Auth's base URL and the Server Actions origin
// check all read. An explicit SITE_URL always wins: production sets https://www.rutaopta.org, the public host the landing rewrites to this site,
// while Netlify's URL here is the blog site's own *.netlify.app host. Without one, a deploy preview or branch deploy uses DEPLOY_PRIME_URL (its
// new files exist there) and a local build uses URL if the shell has it. Production never falls back to Netlify's address: it stops the build.
// Netlify Functions see only URL at runtime, so the choice is inlined at build for every server bundle (changing SITE_URL needs a rebuild); a
// local build with none leaves env.ts to read the runtime variable, then localhost
const preview = context === 'deploy-preview' || context === 'branch-deploy';
const siteUrl = process.env.SITE_URL || (preview && process.env.DEPLOY_PRIME_URL) || (context === 'production' ? undefined : process.env.URL) || undefined;
if (context === 'production' && !siteUrl) {
  throw new Error(`Production builds need SITE_URL=https://www.rutaopta.org (Netlify, Production context): the build never takes the blog site's own address as the public one.`);
}

// Behind the landing's rewrite the browser's Origin is the public host while this site sees its own, and Next rejects a Server Action whose
// Origin host differs from the host it sees (docs: serverActions.allowedOrigins, matched on host, port included). The public host comes from the
// same address as everything else, so previews, e2e (localhost:<port>, which needs no entry) and production each get theirs
const publicHost = (() => {
  if (!siteUrl) return undefined;
  try {
    return new URL(siteUrl).host;
  } catch {
    throw new Error(`SITE_URL is not an absolute URL: ${siteUrl}`);
  }
})();

// Until launch every response says noindex. Fail closed: only the exact value 'on' lifts it. It is read here, at build, because the proxy may
// import only i18n and src/ reads process.env through shared/env.ts alone; a catch-all header rule also covers prerendered pages, route
// handlers and assets, whatever path a rewrite leaves. Flipping BLOG_INDEXING needs a rebuild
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
    // The running function does not see CONTEXT, so env.ts learns from this whether it is the production site
    BLOG_DEPLOY_CONTEXT: context,
  },
  headers: async () => [
    // The invitation's token is in its path, so no request from the page may carry the address: Turnstile's script and any link on it learn only the
    // origin. Not no-referrer: a browser puts "Origin: null" on a form it submits itself (the button pressed before the page hydrated) when the policy
    // is no-referrer, and Next refuses a Server Action whose origin is not the site's. strict-origin keeps the Origin header and drops the path
    // Both paths: a header rule matches the path the server sees, and on Netlify the proxy's edge function has already rewritten the Spanish one
    // to the English folder before this site's function runs (measured 2026-12-23: no Referrer-Policy on the blog's host)
    ...['/:locale/blog/invitacion/:token', '/:locale/blog/invite/:token'].map((source) => ({ source, headers: [{ key: 'Referrer-Policy', value: 'strict-origin' }] })),
    // The API answers JSON (Better Auth, the cleanup retry) and is never a page to list, launched or not
    ...(indexing ? [{ source: '/api/:path*', headers: [{ key: 'X-Robots-Tag', value: 'noindex' }] }] : [{ source: '/:path*', headers: [{ key: 'X-Robots-Tag', value: 'noindex' }] }]),
  ],
  // Before the filesystem, as the proxy's rewrites are: a Spanish path always reaches its folder, never [slug] (src/i18n/rewrites.ts)
  rewrites: async () => ({ beforeFiles: localizedRewrites, afterFiles: [], fallback: [] }),
  experimental: { agentFeedback: false, serverActions: { allowedOrigins: publicHost ? [publicHost] : [] } },
};

export default withNextIntl(nextConfig);
