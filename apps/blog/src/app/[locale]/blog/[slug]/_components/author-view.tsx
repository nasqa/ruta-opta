import type { Metadata } from 'next';
import type { Locale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ActionLink, Breadcrumb, JsonLd, Pagination, PostList, breadcrumbList, listingMetadata, profilePage, type Crumb } from '@/modules/reader';
import { getAuthorByHandle, listAuthorPosts } from '@/modules/reader/server';
import { contentLocale } from '@/i18n/routing';
import { siteUrl } from '@/shared/env';
import { paths } from '@/shared/paths';
import styles from './view.module.css';

const absolute = (path: string) => new URL(path, siteUrl()).href;

// An author's page keeps the visibility rule in getAuthorByHandle: no published post, no page. Handles never change, so there is no 308
export const authorMetadata = async (handle: string, locale: Locale, page = 1): Promise<Metadata> => {
  const author = await getAuthorByHandle(locale, handle);
  if (!author) return {};
  const [t, tSite, tPagination] = await Promise.all([getTranslations('Author'), getTranslations('Site'), getTranslations('Pagination')]);

  return listingMetadata({
    title: page === 1 ? author.displayName : tPagination('titled', { title: author.displayName, page }),
    description: author.bio || t('postsHeading', { name: author.displayName }),
    path: paths.authorPage(locale, author.handle, page),
    locale,
    siteName: tSite('name'),
  });
};

export const AuthorView = async ({ handle, locale, page = 1 }: { handle: string; locale: Locale; page?: number }) => {
  const author = await getAuthorByHandle(locale, handle);
  if (!author) notFound();

  const [t, tIndex, { posts, pageCount }] = await Promise.all([getTranslations('Author'), getTranslations('BlogIndex'), listAuthorPosts(locale, author.id, page)]);
  if (page > pageCount) notFound();
  const crumbs: Crumb[] = [{ name: tIndex('title'), href: paths.index(locale) }, { name: author.displayName }];

  return (
    <section className={styles.view}>
      {/* The profile is the author's own address; a later page is a list of their posts */}
      {page === 1 && <JsonLd data={profilePage(author, { locale, url: absolute(paths.author(locale, author.handle)) })} />}
      <JsonLd data={breadcrumbList(crumbs, absolute)} />
      <Breadcrumb crumbs={crumbs} />
      <header className={styles.head}>
        <p className={`${styles.meta} t-overline`}>{t('overline')}</p>
        <h1 className="story-title">{author.displayName}</h1>
        {author.bio && <p lang={locale === contentLocale ? undefined : contentLocale} className="t-body-lg">{author.bio}</p>}
      </header>
      <h2 className="t-heading-md">{t('postsHeading', { name: author.displayName })}</h2>
      {posts.length > 0 ? <PostList posts={posts} /> : <p className="t-body-lg">{t('empty', { name: author.displayName })}</p>}
      <Pagination page={page} pageCount={pageCount} hrefOf={(target) => paths.authorPage(locale, author.handle, target)} />
      <ActionLink href={paths.index(locale)}>{t('all')}</ActionLink>
    </section>
  );
};
