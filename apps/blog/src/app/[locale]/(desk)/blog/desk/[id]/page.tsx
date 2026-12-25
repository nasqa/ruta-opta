import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { z } from 'zod';
import { getPostForEdit, getPostTitle, getTaxonomyOptions, getVersion } from '@/modules/editor/server';
import { ReviewBar } from '@/modules/editor';
import { IllustrationsPanel } from '@/modules/illustrations';
import { loadIllustrationsPanel } from '@/modules/illustrations/server';
import { can } from '@/shared/auth/policy';
import { paths } from '@/shared/paths';
import { AskBylineAlone, deskActor } from '../_components/desk-access';
import { publishReviewedPost } from '../_components/desk-actions';
import { deskTheme, reviewTheme } from '../_components/desk-theme';
import { editorLanguage, editorLinks } from '../_components/editor-links';
import { PostEditorIsland } from '../_components/post-editor-island';
import { SheetSkeleton } from '../_components/sheet-skeleton';
import { VersionView } from './_components/version-view';

// A post that is not this person's has the title of one that does not exist
export const generateMetadata = async ({ params }: PageProps<'/[locale]/blog/desk/[id]'>): Promise<Metadata> => {
  const [t, missing, site, title] = await Promise.all([getTranslations('Editor.preview'), getTranslations('NotFound'), getTranslations('Site'), params.then(({ id }) => getPostTitle(id))]);

  const page = title === null ? missing('title') : title.trim() || t('untitled');

  // Whole, not through the layout's template: Next puts a title in it with String.replace, where a "$&" is not two signs
  return { title: { absolute: site('titleTemplate', { page }) }, robots: { index: false, follow: false } };
};

// One address, two things to do there. Whoever publishes finds a post in review as it was submitted, to publish or to return, and goes on to the draft only by
// asking for it (?editar=1); everyone else, and everyone on any other post, gets the sheet
const PostContent = async ({ params, searchParams }: PageProps<'/[locale]/blog/desk/[id]'>) => {
  const [locale, { id }, { editar }] = await Promise.all([getLocale(), params, searchParams]);
  const actor = await deskActor(paths.deskPost(locale, id));
  // Not a post id, not a post, or not yours: all the same 404
  if (!z.uuid().safeParse(id).success) notFound();
  if (!actor.authorId) return <AskBylineAlone />;
  const { Editor, Media, Illustrations } = await getMessages();
  const links = editorLinks(locale, id);
  const language = await editorLanguage(locale, id, editar === '1' ? '?editar=1' : '');

  const submitted = can(actor, 'post:publish') && editar !== '1' ? await getVersion(id, 'submitted') : null;
  if (submitted?.revisionId) {
    return (
      <>
        <NextIntlClientProvider messages={{ Editor }}>
          <ReviewBar postId={id} revisionId={submitted.revisionId} title={submitted.title} everPublished={submitted.publishedAt !== null} publishAction={publishReviewedPost} theme={reviewTheme} language={language} links={{ desk: links.desk, edit: `${links.self}?editar=1`, live: links.live }} />
        </NextIntlClientProvider>
        <VersionView version={submitted} />
      </>
    );
  }

  const [post, options, panel, site] = await Promise.all([getPostForEdit(id), getTaxonomyOptions(), loadIllustrationsPanel(id), getTranslations('Site')]);
  if (!post) notFound();

  return (
    <NextIntlClientProvider messages={{ Editor, Media, Illustrations }}>
      <PostEditorIsland post={post} options={options} illustrations={panel && <IllustrationsPanel initial={panel} />} theme={deskTheme} language={language} tabTitle={site('titleTemplate', { page: '%s' })} links={links} />
    </NextIntlClientProvider>
  );
};

const PostPage = (props: PageProps<'/[locale]/blog/desk/[id]'>) => (
  <Suspense fallback={<SheetSkeleton />}>
    <PostContent {...props} />
  </Suspense>
);

export default PostPage;
