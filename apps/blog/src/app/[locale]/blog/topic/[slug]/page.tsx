import type { Metadata } from 'next';
import { getLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { listOldTermSlugs, listTermSlugs } from '@/modules/reader/server';
import { slugPattern } from '@/shared/slug';
import { TermView, termMetadata } from '../../_components/term-view';
import { placeholder } from '../../[slug]/_components/segment';

export const ensureStatic = 'navigation';

// Current slugs and the old ones that still redirect, so their 308 is part of the build; the placeholder keeps an empty database valid
export const generateStaticParams = async ({ params: { locale } }: { params: { locale: string } }) => {
  const slugs = [...(await listTermSlugs(locale, 'topic')), ...(await listOldTermSlugs(locale, 'topic'))];

  return (slugs.length > 0 ? slugs : [placeholder]).map((slug) => ({ slug }));
};

const termSlug = (slug: string) => (slugPattern.test(slug) ? slug : notFound());

export const generateMetadata = async ({ params }: PageProps<'/[locale]/blog/topic/[slug]'>): Promise<Metadata> =>
  termMetadata('topic', termSlug((await params).slug), await getLocale(), 1);

const TopicPage = async ({ params }: PageProps<'/[locale]/blog/topic/[slug]'>) => (
  <TermView kind="topic" slug={termSlug((await params).slug)} locale={await getLocale()} page={1} />
);

export default TopicPage;
