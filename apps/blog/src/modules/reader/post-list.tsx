import { useLocale, useTranslations } from 'next-intl';
import { paths } from '@/shared/paths';
import { CoverPicture } from './cover-picture';
import type { PostListItem } from './dto';
import { PostMeta } from './post-meta';
import styles from './post-list.module.css';

// The whole card opens the post, with one link: the title's, whose ::after covers the card (post-list.module.css). The authors' links lie over it and
// lead to their own pages. The cue at the end is for the eyes: the title already names the link.
// Headings are plain h2 with Trama's classes and every link a plain anchor built by paths: no client JS on a list of posts. The format
// (story, report, guide…) leads each item as its overline. A list under a section's own h2 (the posts at the end of a post) takes h3.
// A post with a cover shows it above its text on a phone and beside it on a wider screen (post-list.module.css has the widths); one without is
// text alone, with no hole where a picture would go. The first item of a page's own list is at the top of the page, so its cover does not wait
const coverSizes = '(min-width: 62em) 304px, (min-width: 48em) 32vw, calc(100vw - 48px)';

export const PostList = ({ posts, headingLevel = 2 }: { posts: PostListItem[]; headingLevel?: 2 | 3 }) => {
  const locale = useLocale();
  const t = useTranslations('Post');
  const Heading = headingLevel === 2 ? 'h2' : 'h3';

  return (
    <ul role="list" className={styles.list}>
      {posts.map((post, index) => (
        <li key={post.id}>
          <article className={styles.item}>
            {post.cover && <CoverPicture cover={post.cover} sizes={coverSizes} eager={index === 0 && headingLevel === 2} className={styles.cover} />}
            <div className={styles.text}>
              <p className={`${styles.format} t-overline`}>{t(`formats.${post.format}`)}</p>
              <Heading className={headingLevel === 2 ? 't-heading-md' : 't-heading-sm'}>
                <a href={paths.post(locale, post.slug)} className={styles.open}>
                  {post.title}
                </a>
              </Heading>
              <p className="t-body-md">{post.summary}</p>
              <PostMeta authors={post.authors} publishedAt={post.publishedAt} />
              <span aria-hidden="true" className={`${styles.cue} t-label`}>
                {t('read')}
              </span>
            </div>
          </article>
        </li>
      ))}
    </ul>
  );
};
