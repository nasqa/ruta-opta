import type { Metadata } from 'next';
import type { Locale } from 'next-intl';
import { paths } from '@/shared/paths';
import type { Crumb } from './breadcrumb';
import type { PostDetail } from './dto';

// Metadata and structured data, as pure functions of the DTOs: the byline on the page and the author in the markup come from the same array,
// so they cannot disagree (Google asks that every author shown is marked up). `absolute` turns a path of paths.ts into a full address
type Absolute = (path: string) => string;

const ogLocales: Record<Locale, string> = { es: 'es_CO' };

// The page's own address twice: canonical, and its single hreflang (a page exists only in the locales that have its namespace, and a post is
// in one locale until it has a translation, so there is no x-default and no alternate to point at). Every page also announces the feed
export const pageAlternates = (locale: Locale, path: string, siteName: string): NonNullable<Metadata['alternates']> => ({
  canonical: path,
  languages: { [locale]: path },
  types: { 'application/rss+xml': [{ url: paths.feed(locale), title: siteName }] },
});

type CardInput = { title: string; description: string; path: string; locale: Locale; siteName: string };

const card = ({ title, description, path, locale, siteName }: CardInput): Pick<Metadata, 'openGraph' | 'twitter'> => ({
  openGraph: { type: 'website', siteName, title, description, url: path, locale: ogLocales[locale] },
  twitter: { card: 'summary', title, description },
});

// A listing page (the index, a topic, a territory, an author): `noindex` below the thin-page threshold, followed so the posts are still found
export const listingMetadata = ({ indexable = true, ...input }: CardInput & { indexable?: boolean }): Metadata => ({
  title: input.title,
  description: input.description || undefined,
  alternates: pageAlternates(input.locale, input.path, input.siteName),
  ...(indexable ? {} : { robots: { index: false, follow: true } }),
  ...card(input),
});

// The card is the OG image generated at publish time (1200 by 630 JPEG): without one the post says nothing about an image, and X gets the
// small summary card instead of a large card with nothing in it
export const postMetadata = (post: PostDetail, { locale, path, siteName }: { locale: Locale; path: string; siteName: string }): Metadata => {
  const section = post.terms.find((term) => term.primary)?.name;
  const image = post.ogImageUrl ? [{ url: post.ogImageUrl, width: 1200, height: 630, type: 'image/jpeg', alt: post.title }] : undefined;

  return {
    title: post.title,
    description: post.summary,
    alternates: pageAlternates(locale, path, siteName),
    authors: post.authors.map(({ displayName }) => ({ name: displayName })),
    openGraph: {
      type: 'article',
      siteName,
      title: post.title,
      description: post.summary,
      url: path,
      locale: ogLocales[locale],
      publishedTime: post.publishedAt.toISOString(),
      modifiedTime: post.updatedAt.toISOString(),
      authors: post.authors.map(({ displayName }) => displayName),
      section,
      tags: post.terms.filter((term) => term.kind === 'topic').map((term) => term.name),
      images: image,
    },
    twitter: { card: image ? 'summary_large_image' : 'summary', title: post.title, description: post.summary, images: image },
  };
};

export const breadcrumbList = (crumbs: Crumb[], absolute: Absolute) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: crumbs.map(({ name, href }, index) => ({
    '@type': 'ListItem',
    position: index + 1,
    name,
    // The last item is the page itself: Google wants no item there
    ...(href && index < crumbs.length - 1 ? { item: absolute(href) } : {}),
  })),
});

type PostMarkup = { locale: Locale; absolute: Absolute; authorPath: (handle: string) => string; path: string; publisher: { name: string; url: string } };

export const postStructuredData = (post: PostDetail, { locale, absolute, authorPath, path, publisher }: PostMarkup) => ({
  '@context': 'https://schema.org',
  '@type': 'BlogPosting',
  headline: post.title,
  description: post.summary,
  image: post.ogImageUrl ? [post.ogImageUrl] : undefined,
  datePublished: post.publishedAt.toISOString(),
  dateModified: post.updatedAt.toISOString(),
  // Every author on the page, each in its own object, linking to the page their name links to
  author: post.authors.map(({ displayName, handle }) => ({ '@type': 'Person', name: displayName, url: absolute(authorPath(handle)) })),
  inLanguage: locale,
  mainEntityOfPage: { '@type': 'WebPage', '@id': absolute(path) },
  publisher: { '@type': 'Organization', ...publisher },
  articleSection: post.terms.find((term) => term.primary)?.name,
  keywords: post.terms.filter((term) => term.kind === 'topic').map((term) => term.name),
  contentLocation: post.terms.filter((term) => term.kind === 'territory').map((term) => ({ '@type': 'AdministrativeArea', name: term.name })),
});
