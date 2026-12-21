import { getTranslations } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { rssFeed } from '@/modules/reader';
import { listFeedPosts } from '@/modules/reader/server';
import { routing } from '@/i18n/routing';
import { siteUrl } from '@/shared/env';
import { paths } from '@/shared/paths';

export const generateStaticParams = () => routing.locales.map((locale) => ({ locale }));

// An adapter: the module owns the reading and the XML, this only names the request's locale and answers. Prerendered per locale; publishing
// invalidates tags.feed, which rebuilds it on the next request
export const GET = async (_request: Request, { params }: RouteContext<'/[locale]/blog/feed.xml'>) => {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return new Response(null, { status: 404 });
  const [t, entries] = await Promise.all([getTranslations({ locale, namespace: 'Site' }), listFeedPosts(locale)]);
  const body = rssFeed({
    title: t('name'),
    description: t('description'),
    language: locale,
    entries,
    selfPath: paths.feed(locale),
    homePath: paths.index(locale),
    postPath: (slug) => paths.post(locale, slug),
    absolute: (path) => new URL(path, siteUrl()).href,
  });

  return new Response(body, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } });
};
