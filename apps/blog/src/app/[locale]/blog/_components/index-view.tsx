import type { Metadata } from 'next';
import type { Locale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { JsonLd, Pagination, PostList, collectionPage, listingMetadata } from '@/modules/reader';
import { listPublishedPosts } from '@/modules/reader/server';
import { siteUrl } from '@/shared/env';
import { paths } from '@/shared/paths';
import styles from '../page.module.css';

// The index at /es/blog (page 1) and /es/blog/pagina/{n}. A page past the last is a 404; /pagina/1 is the route's 308 to the list itself
export const indexMetadata = async (locale: Locale, page: number): Promise<Metadata> => {
  const [t, tSite, tPagination] = await Promise.all([getTranslations('BlogIndex'), getTranslations('Site'), getTranslations('Pagination')]);
  const metadata = listingMetadata({
    title: page === 1 ? tSite('name') : tPagination('titled', { title: t('title'), page }),
    description: t('intro'),
    path: paths.indexPage(locale, page),
    locale,
    siteName: tSite('name'),
  });

  // The site's own name is the first page's title: the template would repeat it
  return page === 1 ? { ...metadata, title: { absolute: tSite('name') } } : metadata;
};

const absolute = (path: string) => new URL(path, siteUrl()).href;

export const IndexView = async ({ locale, page }: { locale: Locale; page: number }) => {
  const [t, tSite, tPagination] = await Promise.all([getTranslations('BlogIndex'), getTranslations('Site'), getTranslations('Pagination')]);
  const { posts, pageCount } = await listPublishedPosts(locale, page);
  if (page > pageCount) notFound();
  const collection = collectionPage({
    name: page === 1 ? tSite('name') : tPagination('titled', { title: t('title'), page }),
    description: t('intro'),
    url: absolute(paths.indexPage(locale, page)),
    locale,
    blog: { name: tSite('name'), url: absolute(paths.index(locale)) },
  });

  return (
    <>
      <JsonLd data={collection} />
      {/* The page's name is a label over its stories: the first one's title is the largest text. The attribute asks the layout for the wide column */}
      <header className={styles.head} data-wide="">
        <h1 className="t-overline">{t('title')}</h1>
        <p className="t-body-sm">{t('intro')}</p>
      </header>
      {posts.length > 0 ? <PostList posts={posts} layout="home" lead={page === 1} /> : <p className="t-body-lg">{t('empty')}</p>}
      <Pagination page={page} pageCount={pageCount} hrefOf={(target) => paths.indexPage(locale, target)} />
    </>
  );
};
