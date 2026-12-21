import { hasLocale } from 'next-intl';
import { sitemapXml } from '@/modules/reader';
import { indexingOn, listSitemapEntries } from '@/modules/reader/server';
import { routing } from '@/i18n/routing';
import { siteUrl } from '@/shared/env';
import { paths } from '@/shared/paths';

// A file named sitemap.xml is Next's metadata-route convention, which ignores generateStaticParams: this handler runs per request, and the
// work in it is the cached read. Empty until BLOG_INDEXING is on: a sitemap that lists pages every response tells crawlers to drop would contradict itself
export const GET = async (_request: Request, { params }: RouteContext<'/[locale]/blog/sitemap.xml'>) => {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return new Response(null, { status: 404 });
  const entries = indexingOn() ? await listSitemapEntries(locale) : [];
  const body = sitemapXml({
    entries,
    pathOf: ({ kind, slug }) => {
      if (kind === 'index') return paths.index(locale);
      if (kind === 'post') return paths.post(locale, slug);
      if (kind === 'author') return paths.author(locale, slug);
      return kind === 'topic' ? paths.topic(locale, slug) : paths.territory(locale, slug);
    },
    absolute: (path) => new URL(path, siteUrl()).href,
  });

  return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
