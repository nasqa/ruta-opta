import type { Metadata } from 'next';
import { getLocale } from 'next-intl/server';
import { notFound, permanentRedirect } from 'next/navigation';
import { getAuthorByHandle, listAuthorPageParams } from '@/modules/reader/server';
import { paths } from '@/shared/paths';
import { parsePage, placeholderPage } from '../../../_components/page-number';
import { AuthorView, authorMetadata } from '../../_components/author-view';
import { parseSegment, placeholder } from '../../_components/segment';

export const ensureStatic = 'navigation';

// Authors with a second page only; /@handle/pagina/N exists for them alone, and /{post-slug}/pagina/N is never a page
export const generateStaticParams = async ({ params: { locale } }: { params: { locale: string } }) => {
  const entries = await listAuthorPageParams(locale);

  return (entries.length > 0 ? entries.map(({ handle, page }) => ({ slug: `@${handle}`, page: String(page) })) : [{ slug: placeholder, page: placeholderPage }]);
};

const authorHandle = (segment: string) => {
  const parsed = parseSegment(segment);

  return parsed.kind === 'author' ? parsed.handle : notFound();
};

export const generateMetadata = async ({ params }: PageProps<'/[locale]/blog/[slug]/page/[page]'>): Promise<Metadata> => {
  const { slug, page } = await params;
  const number = parsePage(page);

  return number === 1 ? {} : authorMetadata(authorHandle(slug), await getLocale(), number);
};

const AuthorPageN = async ({ params }: PageProps<'/[locale]/blog/[slug]/page/[page]'>) => {
  const { slug, page } = await params;
  const handle = authorHandle(slug);
  const number = parsePage(page);
  const locale = await getLocale();
  // The first page has one address: the author's own. An author who is not public is a 404, not a redirect to one
  if (number === 1) return (await getAuthorByHandle(locale, handle)) ? permanentRedirect(paths.author(locale, handle)) : notFound();

  return <AuthorView handle={handle} locale={locale} page={number} />;
};

export default AuthorPageN;
