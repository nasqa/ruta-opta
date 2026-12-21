import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { Skeleton } from '@mantine/core';
import { z } from 'zod';
import { redirect } from '@/i18n/navigation';
import { getPostForEdit, getTaxonomyOptions } from '@/modules/editor/server';
import { getActor } from '@/shared/auth/actor';
import { paths } from '@/shared/paths';
import { PostEditorIsland } from './_components/post-editor-island';
import styles from './page.module.css';

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations('Editor');

  return { title: t('title.label'), robots: { index: false, follow: false } };
};

const EditContent = async ({ params }: { params: PageProps<'/[locale]/blog/desk/[id]'>['params'] }) => {
  const [locale, actor, { id }] = await Promise.all([getLocale(), getActor(), params]);
  if (!actor) return redirect({ href: { pathname: '/blog/sign-in', query: { next: paths.deskPost(locale, id) } }, locale });
  // Not a post id, not a post, or not yours: all the same 404
  if (!z.uuid().safeParse(id).success) notFound();
  const [post, options, messages] = await Promise.all([getPostForEdit(id), getTaxonomyOptions(), getMessages()]);
  if (!post) notFound();

  return (
    <NextIntlClientProvider messages={{ Editor: messages.Editor, Media: messages.Media }}>
      <PostEditorIsland post={post} options={options} links={{ desk: paths.desk(locale), preview: paths.deskPreview(locale, post.id), live: post.slug ? paths.post(locale, post.slug) : null }} />
    </NextIntlClientProvider>
  );
};

const EditSkeleton = () => (
  <div className={styles.skeleton} aria-hidden="true">
    <Skeleton height="var(--space-7)" />
    <Skeleton height="var(--space-9)" />
    <Skeleton height="var(--space-10)" />
  </div>
);

const EditPage = ({ params }: PageProps<'/[locale]/blog/desk/[id]'>) => (
  <div className={styles.page}>
    <Suspense fallback={<EditSkeleton />}>
      <EditContent params={params} />
    </Suspense>
  </div>
);

export default EditPage;
