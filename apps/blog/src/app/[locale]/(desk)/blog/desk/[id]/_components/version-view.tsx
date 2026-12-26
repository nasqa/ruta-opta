import { getFormatter, getTranslations } from 'next-intl/server';
import type { PostVersion } from '@/modules/editor';
import { ArticleOpening, PostMeta, TermLine, summaryLeads } from '@/modules/reader';
import { PostBody, readingMinutes, resolveBody, resolveCover } from '@/modules/reader/server';
import { contentLocale } from '@/i18n/routing';
import { previewFileOfKey } from '@/shared/media-variants';
import { paths } from '@/shared/paths';
import styles from './version-view.module.css';

// A version of a post as its public page will show it: the reader's own parts, in the order of blog/[slug]/_components/post-view.tsx, on what the desk
// holds. A picture has no public address until a post that shows it is published, so here it comes from the desk's private route
export const VersionView = async ({ version }: { version: PostVersion }) => {
  const [t, tPost, format] = await Promise.all([getTranslations('Editor.preview'), getTranslations('Post'), getFormatter()]);
  const urlOf = (mediaId: string, key: string) => paths.deskMedia(version.id, previewFileOfKey(mediaId, key));
  const [body, cover] = await Promise.all([resolveBody(version.id, version.body, urlOf), version.cover ? resolveCover(version.cover.mediaId, version.cover.alt, urlOf) : null]);
  const minutes = readingMinutes(version.body);

  return (
    <main className={styles.main}>
      <article className="reading-grid">
        <ArticleOpening cover={cover}>
          <header className={styles.head}>
            <TermLine format={tPost(`formats.${version.format}`)} terms={version.terms.map((term) => ({ ...term, live: false }))} />
            <h1 lang={version.title ? contentLocale : undefined} className="story-title">
              {version.title || t('untitled')}
            </h1>
            {summaryLeads(version.summary, version.body) && <p lang={contentLocale} className="t-body-lg">{version.summary}</p>}
            {/* Not public yet: today's date, which is the one it would get, and a byline with no link, because its page may not exist either */}
            {version.publishedAt ? (
              <PostMeta authors={version.authors} publishedAt={new Date(version.publishedAt)} minutes={minutes} labelled />
            ) : (
              <p className={`${styles.quiet} t-body-sm`}>{t('meta', { names: format.list(version.authors.map((author) => author.displayName)), date: format.dateTime(new Date(), { dateStyle: 'long' }), minutes })}</p>
            )}
          </header>
        </ArticleOpening>
        {body ? <PostBody doc={body.doc} images={body.images} lang={contentLocale} /> : <p className="t-body-lg">{tPost('bodyRefused')}</p>}
      </article>
    </main>
  );
};
