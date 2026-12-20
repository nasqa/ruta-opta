import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { PostList } from '@/modules/reader';
import { listPublishedPosts } from '@/modules/reader/server';
import { paths } from '@/shared/paths';
import styles from './page.module.css';

// The list is read through the cache and rebuilt on publish (tag), never per request
export const ensureStatic = 'navigation';

export const generateMetadata = async (): Promise<Metadata> => {
  const [locale, t] = await Promise.all([getLocale(), getTranslations('Site')]);

  // The site's own name is the index's title: the template would repeat it
  return { title: { absolute: t('name') }, alternates: { canonical: paths.index(locale) } };
};

const BlogIndexPage = async () => {
  const locale = await getLocale();
  const t = await getTranslations('BlogIndex');
  const { posts } = await listPublishedPosts(locale, 1);

  return (
    <>
      <header className={styles.head}>
        <h1 className="t-display-lg">{t('title')}</h1>
        <p className="t-body-lg">{t('intro')}</p>
      </header>
      {posts.length > 0 ? <PostList posts={posts} /> : <p className="t-body-lg">{t('empty')}</p>}
    </>
  );
};

export default BlogIndexPage;
