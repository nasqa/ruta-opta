// URL slugs and handles: ASCII-folded, lowercase, hyphen-separated. The same pattern is a CHECK in the database
export const slugPattern = /^[a-z0-9]+(-[a-z0-9]+)*$/;

// Posts share /{locale}/blog/{slug} with these route folders and with @handle; the desk, auth and assets live here too
export const reservedSlugs = new Set([
  'tema', 'temas', 'territorio', 'territorios', 'serie', 'series', 'autor', 'autores', 'pagina', 'feed', 'rss', 'buscar', 'escritorio', 'entrar',
  'salir', 'cuenta', 'invitacion', 'api', 'sitemap', 'topic', 'topics', 'territory', 'territories', 'page', 'author', 'search', 'desk',
  'sign-in', 'account', 'invite', 'new', 'labels', 'team', 'preview', 'illustrations', 'nuevo', 'etiquetas', 'equipo', 'vista-previa', 'ilustraciones', 'blog', 'admin', 'editor', 'ruta-opta', 'opta',
]);

export const slugify = (value: string, maxLength = 80) =>
  value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLength)
    .replace(/-+$/g, '');

export const isPostSlug = (slug: string) => slugPattern.test(slug) && !reservedSlugs.has(slug);
export const isHandle = (handle: string) => slugPattern.test(handle) && handle.length >= 3 && handle.length <= 30 && !reservedSlugs.has(handle);

// /es/blog/@ana arrives as "@ana" or "%40ana" depending on the client: one segment, branched on the leading @. Total: a malformed escape (%zz)
// is not a handle, and decodeURIComponent would throw a URIError (a 500) for a caller that did not expect it
export const handleFromSegment = (segment: string) => {
  try {
    const decoded = decodeURIComponent(segment);
    return decoded.startsWith('@') ? decoded.slice(1) : undefined;
  } catch {
    return undefined;
  }
};
