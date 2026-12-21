import type { Metadata } from 'next';
import { getLocale } from 'next-intl/server';
import { permanentRedirect } from 'next/navigation';
import { listIndexPages } from '@/modules/reader/server';
import { paths } from '@/shared/paths';
import { IndexView, indexMetadata } from '../../_components/index-view';
import { parsePage, placeholderPage } from '../../_components/page-number';

export const ensureStatic = 'navigation';

// Only the pages that exist; with a single page the placeholder keeps the build valid and answers 404
export const generateStaticParams = async ({ params: { locale } }: { params: { locale: string } }) => {
  const pages = await listIndexPages(locale);

  return (pages.length > 0 ? pages.map(String) : [placeholderPage]).map((page) => ({ page }));
};

export const generateMetadata = async ({ params }: PageProps<'/[locale]/blog/page/[page]'>): Promise<Metadata> => {
  const page = parsePage((await params).page);

  return page === 1 ? {} : indexMetadata(await getLocale(), page);
};

const BlogIndexPageN = async ({ params }: PageProps<'/[locale]/blog/page/[page]'>) => {
  const page = parsePage((await params).page);
  const locale = await getLocale();
  // The first page has one address, the list: /pagina/1 is a second URL for it
  if (page === 1) permanentRedirect(paths.index(locale));

  return <IndexView locale={locale} page={page} />;
};

export default BlogIndexPageN;
