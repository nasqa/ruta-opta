import type { Metadata } from 'next';
import { getLocale } from 'next-intl/server';
import { IndexView, indexMetadata } from './_components/index-view';

// The list is read through the cache and rebuilt on publish (tag), never per request
export const ensureStatic = 'navigation';

export const generateMetadata = async (): Promise<Metadata> => indexMetadata(await getLocale(), 1);

const BlogIndexPage = async () => <IndexView locale={await getLocale()} page={1} />;

export default BlogIndexPage;
