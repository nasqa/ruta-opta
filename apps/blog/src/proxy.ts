import createMiddleware from 'next-intl/middleware';
import { routing } from '@/i18n/routing';

// Only next-intl's: it gives every page its locale prefix and maps the Spanish paths to the English folders. Authorization is never decided
// here (Proxy is not a security boundary): the data layer and the actions check the actor
export default createMiddleware(routing);

export const config = {
  // Every path except the auth API, the assets (/blog-static is assetPrefix), Next's internals and files with an extension. The auth API and
  // the assets sit outside [locale]; a path matched here would get a locale and 404. Next takes only a literal here
  matcher: '/((?!api|blog-static|_next|_vercel|.*\\..*).*)',
};
