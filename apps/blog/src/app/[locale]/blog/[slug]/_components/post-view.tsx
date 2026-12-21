import { Button } from '@mantine/core';
import type { Metadata } from 'next';
import type { Locale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { PostMeta } from '@/modules/reader';
import { getPostBySlug } from '@/modules/reader/server';
import { paths } from '@/shared/paths';
import { ReactionsSlot } from './reactions-slot';
import styles from './view.module.css';

export const postMetadata = async (slug: string, locale: Locale): Promise<Metadata> => {
  const post = await getPostBySlug(locale, slug);
  if (!post) return {};

  return { title: post.title, description: post.summary, alternates: { canonical: paths.post(locale, post.slug) } };
};

// The body is a placeholder until the reader's static renderer (rich-text) arrives; everything around it is the published revision
export const PostView = async ({ slug, locale }: { slug: string; locale: Locale }) => {
  const post = await getPostBySlug(locale, slug);
  if (!post) notFound();

  const [t, tTerm] = await Promise.all([getTranslations('Post'), getTranslations('Term')]);

  return (
    <article className={styles.view}>
      <header className={styles.head}>
        <h1 className="t-display-lg">{post.title}</h1>
        <p className="t-body-lg">{post.summary}</p>
        <PostMeta authors={post.authors} publishedAt={post.publishedAt} />
      </header>
      <p className="t-body-lg">{t('bodyPending')}</p>
      {/* SLOT (workstream E): the "Apoyo" island, between the body and what follows it. One line; it takes the post's id and path */}
      <ReactionsSlot postId={post.id} path={paths.post(locale, post.slug)} />
      {post.terms.length > 0 && (
        <ul role="list" className={`${styles.terms} t-body-sm`}>
          {post.terms.map((term) => (
            <li key={term.id}>
              <span className={styles.meta}>{tTerm(term.kind)}</span> {term.name}
            </li>
          ))}
        </ul>
      )}
      <Button component="a" href={paths.index(locale)} variant="default" className={styles.back}>
        {t('all')}
      </Button>
    </article>
  );
};
