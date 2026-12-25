import type { Metadata } from 'next';
import { getLocale } from 'next-intl/server';
import { listAuthorHandles, listOldPostSlugs, listPostSlugs } from '@/modules/reader/server';
import { contentLocale } from '@/i18n/routing';
import { AuthorView, authorMetadata } from './_components/author-view';
import { PostView, postMetadata } from './_components/post-view';
import { parseSegment, placeholder } from './_components/segment';

// The first request for a slug that was not prerendered waits for the complete page instead of getting the App Shell with a 200: a made-up
// address must answer 404, never a 200 that streams a not-found page. Everything this route reads is cached ('use cache'), so it stays static
export const ensureStatic = 'navigation';

// Real params when the database has posts or authors; under Cache Components an empty list is a build error, so an empty database gets a
// placeholder that answers 404. An author's segment is "@handle"
export const generateStaticParams = async ({ params: { locale } }: { params: { locale: string } }) => {
  // Old slugs are prerendered too, and so are the ones of the posts written in the other language: their 308 is part of the build, so the first request for
  // one is already a static answer
  const written = await Promise.all([...new Set([locale, contentLocale])].flatMap((language) => [listPostSlugs(language), listOldPostSlugs(language)]));
  const handles = await listAuthorHandles(locale);
  const segments = [...new Set([...written.flat(), ...handles.map((handle) => `@${handle}`)])];

  return (segments.length > 0 ? segments : [placeholder]).map((slug) => ({ slug }));
};

export const generateMetadata = async ({ params }: PageProps<'/[locale]/blog/[slug]'>): Promise<Metadata> => {
  const segment = parseSegment((await params).slug);
  const locale = await getLocale();

  return segment.kind === 'author' ? authorMetadata(segment.handle, locale) : postMetadata(segment.slug, locale);
};

// No loading.tsx and no Suspense above the decision: with ensureStatic the 404 is the response's status, not a streamed not-found page
const PostOrAuthorPage = async ({ params }: PageProps<'/[locale]/blog/[slug]'>) => {
  const segment = parseSegment((await params).slug);
  const locale = await getLocale();

  return segment.kind === 'author' ? <AuthorView handle={segment.handle} locale={locale} /> : <PostView slug={segment.slug} locale={locale} />;
};

export default PostOrAuthorPage;
