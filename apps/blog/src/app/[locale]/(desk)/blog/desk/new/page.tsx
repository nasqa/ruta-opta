import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { blankPost, getTaxonomyOptions } from '@/modules/editor/server';
import { paths } from '@/shared/paths';
import { AskBylineAlone, deskActor } from '../_components/desk-access';
import { deskTheme } from '../_components/desk-theme';
import { PostEditorIsland } from '../_components/post-editor-island';
import { SheetSkeleton } from '../_components/sheet-skeleton';
import { editorLanguage, editorLinks } from '../_components/editor-links';

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations('Editor');

  return { title: t('new'), robots: { index: false, follow: false } };
};

// A blank sheet. Nothing is stored until something is written on it; its address then becomes the post's own
const NewContent = async () => {
  const locale = await getLocale();
  const actor = await deskActor(paths.deskNew(locale));
  if (!actor.authorId) return <AskBylineAlone />;
  const [post, options, { Editor, Media }, site] = await Promise.all([blankPost(), getTaxonomyOptions(), getMessages(), getTranslations('Site')]);
  if (!post) notFound();
  const language = await editorLanguage(locale, post.id);

  return (
    <NextIntlClientProvider messages={{ Editor, Media }}>
      <PostEditorIsland post={post} options={options} theme={deskTheme} language={language} tabTitle={site('titleTemplate', { page: '%s' })} links={editorLinks(locale, post.id)} />
    </NextIntlClientProvider>
  );
};

const NewPage = () => (
  <Suspense fallback={<SheetSkeleton />}>
    <NewContent />
  </Suspense>
);

export default NewPage;
