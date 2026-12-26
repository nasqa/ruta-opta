import { useLocale, useTranslations } from 'next-intl';
import { paths } from '@/shared/paths';
import { CoverPicture } from './cover-picture';
import type { PostListItem } from './dto';
import { MarkCover } from './mark-cover';
import { markCrops } from './mark-crops';
import { PostMeta } from './post-meta';
import styles from './post-list.module.css';

// How wide each cover is drawn (post-list.module.css), so the browser takes the right file: the home's first post, its cards, and a list's rows
const phoneRow = 'calc(33vw - 21px)';
const sizes = {
  lead: '(min-width: 75em) 644px, (min-width: 62em) calc(58vw - 56px), 100vw',
  half: `(min-width: 75em) 564px, (min-width: 48em) calc(50vw - 36px), ${phoneRow}`,
  card: `(min-width: 75em) 368px, (min-width: 62em) calc(33vw - 32px), (min-width: 48em) calc(50vw - 36px), ${phoneRow}`,
  // The same cards in the narrower page of a post
  narrowHalf: `(min-width: 62em) 460px, (min-width: 48em) calc(50vw - 36px), ${phoneRow}`,
  narrowCard: `(min-width: 62em) 299px, (min-width: 48em) calc(33vw - 32px), ${phoneRow}`,
  row: `(min-width: 62em) 307px, (min-width: 48em) calc(33vw - 24px), ${phoneRow}`,
};

// The home's cards fill their grid whatever their number, so its shape depends on it: on a wide screen lines of three, after two halves when two are left
// over and four when one is; a single card is a row (`wide`). On a tablet lines of two, and an odd first card is a row (`odd`)
const shapeOf = (index: number, cards: number) => {
  const half = index < [0, cards > 1 ? 4 : 0, 2][cards % 3];
  return { wide: cards === 1, odd: cards % 2 === 1 && index === 0, half };
};

// The browser asks for a post's page when a reader may be about to open it, so it opens at once: on a desktop when the pointer rests on its card, and on a
// phone, which has no pointer, when Chrome sees its title stay in view as the list scrolls (some three posts in a whole page of the list, two at a time).
// A prefetch, never a prerender: no script of the post runs before the visit. A browser that does not know the rule skips it, and nothing is downloaded
// for it: these are lines of the HTML
const prefetchPosts = JSON.stringify({ prefetch: [{ where: { selector_matches: 'a[data-post]' }, eagerness: 'moderate' }] });

type PostListProps = { posts: PostListItem[]; headingLevel?: 2 | 3; layout?: 'rows' | 'home' | 'related'; lead?: boolean };

// The whole card opens the post, with one link: the title's, whose ::after covers the card. The authors' links lie over it and lead to their own pages.
// Headings are plain and every link a plain anchor built by paths: no client JS on a list of posts.
// `home` is the blog's front page: with `lead` the newest post comes first, large, and the rest are cards that fill their grid whatever their number.
// `related` is the same cards under a post, in its narrower page: three to choose from, so all are read alike, and one without a photo has the mark in its place.
// `rows` is any other list. In it and on the home a post without a cover is a text set to be one, not a card with a hole. Only a cover at the top of the page does not wait
export const PostList = ({ posts, headingLevel = 2, layout = 'rows', lead = false }: PostListProps) => {
  const locale = useLocale();
  const t = useTranslations('Post');
  // A post in another language than the page's says so, to the eye and to whatever reads it aloud
  const other = (post: PostListItem) => (post.locale === locale ? {} : { lang: post.locale });
  const cards = layout !== 'rows';
  const related = layout === 'related';
  const bare = related ? posts.filter((post) => !post.cover) : [];
  const crops = markCrops(bare.map((post) => post.id));
  const [halfSize, cardSize] = related ? [sizes.narrowHalf, sizes.narrowCard] : [sizes.half, sizes.card];
  const Heading = headingLevel === 2 ? 'h2' : 'h3';

  return (
    <>
      <script type="speculationrules" dangerouslySetInnerHTML={{ __html: prefetchPosts }} />
      <ul role="list" className={`${styles.list} ${cards ? styles.home : styles.rows} ${related ? styles.related : ''}`}>
        {posts.map((post, index) => {
          const leads = lead && index === 0;
          const { wide, odd, half } = shapeOf(index - Number(lead), posts.length - Number(lead));
          const shape = leads ? styles.lead : [wide && styles.wide, odd && !related && styles.odd, half && styles.half].filter(Boolean).join(' ');
          return (
            <li key={post.id} className={cards ? shape : undefined}>
              <article className={`${styles.item} ${post.cover || related ? '' : styles.plain}`}>
                {post.cover && <CoverPicture cover={post.cover} name={post.id} sizes={leads ? sizes.lead : layout === 'rows' || wide ? sizes.row : half ? halfSize : cardSize} eager={index === 0 && headingLevel === 2} className={styles.cover} />}
                {related && !post.cover && (
                  <div className={styles.mark}>
                    <MarkCover crop={crops[bare.indexOf(post)]} className={styles.cover} />
                  </div>
                )}
                <div className={styles.text}>
                  <p className={`${styles.format} t-overline`}>
                    {t(`formats.${post.format}`)}
                    {post.locale !== locale && <span className={styles.written}>{t('writtenIn', { language: post.locale })}</span>}
                  </p>
                  <Heading className={`${styles.title} ${leads ? 'story-title' : 't-heading-sm'}`}>
                    <a href={paths.post(post.locale, post.slug)} {...other(post)} hrefLang={post.locale === locale ? undefined : post.locale} data-post="" className={styles.open}>
                      {post.title}
                    </a>
                  </Heading>
                  {/* Under a post a card is a way on, not a page of the blog: its title and what it takes to read it */}
                  {!related && <p {...other(post)} className={`${styles.summary} ${leads ? 't-body-lg' : 't-body-md'}`}>{post.summary}</p>}
                  <PostMeta authors={related ? undefined : post.authors} publishedAt={post.publishedAt} minutes={post.minutes} compact />
                  {/* For the eyes: the title already names the link */}
                  {leads && (
                    <span aria-hidden="true" className={`${styles.cue} t-label`}>
                      {t('read')}
                    </span>
                  )}
                </div>
              </article>
            </li>
          );
        })}
      </ul>
    </>
  );
};
