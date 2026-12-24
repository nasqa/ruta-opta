import { getFormatter, getLocale, getTranslations } from 'next-intl/server';
import type { PostVersion } from '@/modules/editor';
import { ArticleCover, PostMeta, TermChips, summaryLeads } from '@/modules/reader';
import { PostBody, readingMinutes, resolveBody, resolveCover } from '@/modules/reader/server';
import { previewFileOfKey } from '@/shared/media-variants';
import { paths } from '@/shared/paths';
import styles from './version-view.module.css';

// A version of a post as its public page will show it: the reader's own parts, in the order of blog/[slug]/_components/post-view.tsx, on what the desk
// holds. A picture has no public address until a post that shows it is published, so here it comes from the desk's private route
export const VersionView = async ({ version }: { version: PostVersion }) => {
  const [locale, t, tPost, format] = await Promise.all([getLocale(), getTranslations('Editor.preview'), getTranslations('Post'), getFormatter()]);
  const urlOf = (mediaId: string, key: string) => paths.deskMedia(locale, version.id, previewFileOfKey(mediaId, key));
  const [body, cover] = await Promise.all([resolveBody(version.id, version.body, urlOf), version.cover ? resolveCover(version.cover.mediaId, version.cover.alt, urlOf) : null]);
  const minutes = readingMinutes(version.body);

  return (
    <main className={styles.main}>
      <article className="reading-grid">
        <header className={styles.head}>
          <p className={`${styles.quiet} t-overline`}>{tPost(`formats.${version.format}`)}</p>
          <h1 className="story-title">{version.title || t('untitled')}</h1>
          {summaryLeads(version.summary, version.body) && <p className="t-body-lg">{version.summary}</p>}
          {/* Not public yet: today's date, which is the one it would get, and a byline with no link, because its page may not exist either */}
          {version.publishedAt ? (
            <PostMeta authors={version.authors} publishedAt={new Date(version.publishedAt)} minutes={minutes} labelled />
          ) : (
            <p className={`${styles.quiet} t-body-sm`}>{t('meta', { names: format.list(version.authors.map((author) => author.displayName)), date: format.dateTime(new Date(), { dateStyle: 'long' }), minutes })}</p>
          )}
          <TermChips terms={version.terms.map((term) => ({ ...term, live: false }))} />
        </header>
        {cover && <ArticleCover cover={cover} />}
        {body ? <PostBody doc={body.doc} images={body.images} /> : <p className="t-body-lg">{tPost('bodyRefused')}</p>}
      </article>
    </main>
  );
};
