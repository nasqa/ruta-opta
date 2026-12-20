import { Button } from '@mantine/core';
import type { Metadata } from 'next';
import type { Locale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { PostList } from '@/modules/reader';
import { getAuthorByHandle, listAuthorPosts } from '@/modules/reader/server';
import { paths } from '@/shared/paths';
import styles from './view.module.css';

export const authorMetadata = async (handle: string, locale: Locale): Promise<Metadata> => {
  const author = await getAuthorByHandle(locale, handle);
  if (!author) return {};

  return { title: author.displayName, description: author.bio || undefined, alternates: { canonical: paths.author(locale, author.handle) } };
};

export const AuthorView = async ({ handle, locale }: { handle: string; locale: Locale }) => {
  const author = await getAuthorByHandle(locale, handle);
  if (!author) notFound();

  const [t, { posts }] = await Promise.all([getTranslations('Author'), listAuthorPosts(locale, author.id, 1)]);

  return (
    <section className={styles.view}>
      <header className={styles.head}>
        <p className={`${styles.meta} t-overline`}>{t('overline')}</p>
        <h1 className="t-display-lg">{author.displayName}</h1>
        {author.bio && <p className="t-body-lg">{author.bio}</p>}
      </header>
      <h2 className="t-heading-md">{t('postsHeading', { name: author.displayName })}</h2>
      {posts.length > 0 ? <PostList posts={posts} /> : <p className="t-body-lg">{t('empty', { name: author.displayName })}</p>}
      <Button component="a" href={paths.index(locale)} variant="default" className={styles.back}>
        {t('all')}
      </Button>
    </section>
  );
};
