import { routing } from './routing';

// The Spanish paths (an English one is its folder) mapped to the English folders as next.config.ts rewrites, built from routing.pathnames so the two cannot drift. The proxy
// does the same, but Netlify runs no edge function for a request the landing proxies to this site (www.rutaopta.org/es/blog/* and /en/blog/*), so only these
// reach that traffic. A source is a Spanish path and a destination an English one, and no source matches an English path, so on the blog's own
// host, where the proxy has already rewritten, they change nothing
const toPattern = (template: string) => template.replace(/\[(\w+)\]/g, ':$1');
// beforeFiles rewrites chain, each one applied to the path the last one left, so /escritorio/nuevo must come before /escritorio/:id: at each
// segment a static name sorts before a parameter
export const specificity = (template: string) => template.split('/').map((segment) => (segment.startsWith('[') ? '1' : '0')).join('');

export const localizedRewrites = routing.locales.flatMap((locale) =>
  Object.entries(routing.pathnames)
    .map(([internal, localized]) => ({ internal, external: typeof localized === 'string' ? localized : localized[locale] }))
    .filter(({ internal, external }) => external !== internal)
    .sort((a, b) => specificity(a.external).localeCompare(specificity(b.external)))
    .map(({ internal, external }) => ({ source: `/${locale}${toPattern(external)}`, destination: `/${locale}${toPattern(internal)}` })),
);
