import { useLocale, useTranslations } from 'next-intl';
import { paths } from '@/shared/paths';
import type { PostSummary } from './dto';
import { PostMeta } from './post-meta';
import styles from './post-list.module.css';

// Headings are plain h2 with Trama's classes and every link a plain anchor built by paths: no client JS on a list of posts. The format
// (story, report, guide…) leads each item as its overline. A list under a section's own h2 (the posts at the end of a post) takes h3
export const PostList = ({ posts, headingLevel = 2 }: { posts: PostSummary[]; headingLevel?: 2 | 3 }) => {
  const locale = useLocale();
  const t = useTranslations('Post');
  const Heading = headingLevel === 2 ? 'h2' : 'h3';

  return (
    <ul role="list" className={styles.list}>
      {posts.map((post) => (
        <li key={post.id}>
          <article className={styles.item}>
            <p className={`${styles.format} t-overline`}>{t(`formats.${post.format}`)}</p>
            <Heading className={headingLevel === 2 ? 't-heading-md' : 't-heading-sm'}>
              <a href={paths.post(locale, post.slug)}>{post.title}</a>
            </Heading>
            <p className="t-body-md">{post.summary}</p>
            <PostMeta authors={post.authors} publishedAt={post.publishedAt} />
          </article>
        </li>
      ))}
    </ul>
  );
};
