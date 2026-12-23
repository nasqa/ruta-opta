import createMiddleware from 'next-intl/middleware';
import { type NextRequest, NextResponse } from 'next/server';
import { routing } from '@/i18n/routing';

const handleI18nRouting = createMiddleware(routing);
// Next's router decodes every path segment and, when it cannot (/es/blog/%zz, /es/%zz), answers 500 text/plain: it asks for a /400 page that an
// app-router app does not have, and no page runs. A rewrite does not help, because Next decodes the original path again to apply it. The
// proxy answers instead, so the status is the honest one for an address nobody can have linked to: 404, no body (nothing to translate). The
// matcher below leaves the auth API and the assets out, so those stay Next's
const malformedEscape = (pathname: string) => {
  try {
    decodeURIComponent(pathname);
    return false;
  } catch {
    return true;
  }
};

// Only next-intl's, and the one guard above: it gives every page its locale prefix and maps the Spanish paths to the English folders.
// Netlify runs no edge function for a request the landing proxies here (www.rutaopta.org/es/blog/*), so behind www neither happens: the
// rewrites in next.config.ts map the same paths there (src/i18n/rewrites.ts), and the guard is missing (a malformed escape answers 500).
// Authorization is never decided here (Proxy is not a security boundary): the data layer and the actions check the actor
const proxy = (request: NextRequest) =>
  malformedEscape(request.nextUrl.pathname) ? new NextResponse(null, { status: 404 }) : handleI18nRouting(request);

export default proxy;

export const config = {
  // Every path except the auth API, the assets (/blog-static is assetPrefix), Next's internals and files with an extension. The auth API and
  // the assets sit outside [locale]; a path matched here would get a locale and 404. Next takes only a literal here
  matcher: '/((?!api|blog-static|_next|_vercel|.*\\..*).*)',
};
