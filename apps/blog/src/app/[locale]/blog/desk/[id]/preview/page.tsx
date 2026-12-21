import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { Button, Skeleton } from '@mantine/core';
import { z } from 'zod';
import { redirect } from '@/i18n/navigation';
import { getPostForEdit } from '@/modules/editor/server';
import { PostBody, resolveBody } from '@/modules/reader/server';
import { getActor } from '@/shared/auth/actor';
import { previewFileOfKey } from '@/shared/media-variants';
import { paths } from '@/shared/paths';
import styles from './page.module.css';

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations('Editor.preview');

  return { title: t('title'), robots: { index: false, follow: false } };
};

// The draft as a reader would see it: the same checks and the same renderer as the public page, on what was saved last. The reader module
// draws it and the editor module says who may see it; this route puts them together
const PreviewContent = async ({ params }: { params: PageProps<'/[locale]/blog/desk/[id]/preview'>['params'] }) => {
  const [locale, t, actor, { id }] = await Promise.all([getLocale(), getTranslations('Editor.preview'), getActor(), params]);
  if (!actor) return redirect({ href: { pathname: '/blog/sign-in', query: { next: paths.deskPreview(locale, id) } }, locale });
  if (!z.uuid().safeParse(id).success) notFound();
  const post = await getPostForEdit(id);
  if (!post) notFound();
  // An upload has no public address until a post that shows it is published: the draft shows it through the desk's private route
  const body = await resolveBody(post.id, post.body, (mediaId, key) => paths.deskMedia(locale, post.id, previewFileOfKey(mediaId, key)));

  return (
    <>
      <p className={`${styles.note} t-body-sm`}>{t('note')}</p>
      <header className={styles.head}>
        <h1 className="t-display-lg">{post.title || t('untitled')}</h1>
        <p className="t-body-lg">{post.summary}</p>
      </header>
      {body && body.doc.content?.length ? <PostBody doc={body.doc} images={body.images} /> : <p className="t-body-lg">{t('empty')}</p>}
      <div>
        <Button component="a" href={paths.deskPost(locale, post.id)} variant="default">
          {t('back')}
        </Button>
      </div>
    </>
  );
};

const PreviewPage = ({ params }: PageProps<'/[locale]/blog/desk/[id]/preview'>) => (
  <div className={styles.page}>
    <Suspense fallback={<Skeleton height="var(--space-10)" />}>
      <PreviewContent params={params} />
    </Suspense>
  </div>
);

export default PreviewPage;
