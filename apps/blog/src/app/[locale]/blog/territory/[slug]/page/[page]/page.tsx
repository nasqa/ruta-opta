import type { Metadata } from 'next';
import { getLocale } from 'next-intl/server';
import { notFound, permanentRedirect } from 'next/navigation';
import { listTermPageParams } from '@/modules/reader/server';
import { paths } from '@/shared/paths';
import { slugPattern } from '@/shared/slug';
import { parsePage, placeholderPage } from '../../../../_components/page-number';
import { TermView, termMetadata } from '../../../../_components/term-view';
import { placeholder } from '../../../../[slug]/_components/segment';

export const ensureStatic = 'navigation';

// Only the terms that have a second page
export const generateStaticParams = async ({ params: { locale } }: { params: { locale: string } }) => {
  const entries = await listTermPageParams(locale, 'territory');

  return entries.length > 0 ? entries.map(({ slug, page }) => ({ slug, page: String(page) })) : [{ slug: placeholder, page: placeholderPage }];
};

const termSlug = (slug: string) => (slugPattern.test(slug) ? slug : notFound());

export const generateMetadata = async ({ params }: PageProps<'/[locale]/blog/territory/[slug]/page/[page]'>): Promise<Metadata> => {
  const { slug, page } = await params;
  const number = parsePage(page);

  return number === 1 ? {} : termMetadata('territory', termSlug(slug), await getLocale(), number);
};

const TerritoryPageN = async ({ params }: PageProps<'/[locale]/blog/territory/[slug]/page/[page]'>) => {
  const { slug, page } = await params;
  const number = parsePage(page);
  const locale = await getLocale();
  // The first page has one address: the term's own
  if (number === 1) permanentRedirect(paths.territory(locale, termSlug(slug)));

  return <TermView kind="territory" slug={termSlug(slug)} locale={locale} page={number} />;
};

export default TerritoryPageN;
