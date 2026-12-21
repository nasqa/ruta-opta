import { useLocale, useTranslations } from 'next-intl';
import { paths } from '@/shared/paths';
import type { PostSummary } from './dto';
import { PostMeta } from './post-meta';
import styles from './post-list.module.css';

// Headings are plain h2 with Trama's classes and every link a plain anchor built by paths: no client JS on a list of posts. The format
// (story, report, guide…) leads each item as its overline
export const PostList = ({ posts }: { posts: PostSummary[] }) => {
  const locale = useLocale();
  const t = useTranslations('Post');

  return (
    <ul role="list" className={styles.list}>
      {posts.map((post) => (
        <li key={post.id}>
          <article className={styles.item}>
            <p className={`${styles.format} t-overline`}>{t(`formats.${post.format}`)}</p>
            <h2 className="t-heading-md">
              <a href={paths.post(locale, post.slug)}>{post.title}</a>
            </h2>
            <p className="t-body-md">{post.summary}</p>
            <PostMeta authors={post.authors} publishedAt={post.publishedAt} />
          </article>
        </li>
      ))}
    </ul>
  );
};
