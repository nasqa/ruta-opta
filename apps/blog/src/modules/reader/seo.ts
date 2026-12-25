import type { Metadata } from 'next';
import type { Locale } from 'next-intl';
import { contentLocale } from '@/i18n/routing';
import { paths } from '@/shared/paths';
import type { Crumb } from './breadcrumb';
import type { AuthorProfile, Cover, PostDetail } from './dto';

// Metadata and structured data, as pure functions of the DTOs: the byline on the page and the author in the markup come from the same array,
// so they cannot disagree (Google asks that every author shown is marked up). `absolute` turns a path of paths.ts into a full address
type Absolute = (path: string) => string;

const ogLocales: Record<Locale, string> = { es: 'es_CO', en: 'en_US' };

// The page's own address twice: canonical, and its single hreflang (a post is in one locale until it has a translation, and a list in another language
// is left out of the search engines, so there is no x-default and no alternate to point at). Every page in the language of the posts also announces their
// feed; no other language has one
export const pageAlternates = (locale: Locale, path: string, siteName: string): NonNullable<Metadata['alternates']> => ({
  canonical: path,
  ...(locale === contentLocale && { languages: { [locale]: path }, types: { 'application/rss+xml': [{ url: paths.feed(locale), title: siteName }] } }),
});

type CardInput = { title: string; description: string; path: string; locale: Locale; siteName: string };

const card = ({ title, description, path, locale, siteName }: CardInput): Pick<Metadata, 'openGraph' | 'twitter'> => ({
  openGraph: { type: 'website', siteName, title, description, url: path, locale: ogLocales[locale] },
  twitter: { card: 'summary', title, description },
});

// A listing page (the index, a topic, a territory, an author): `noindex` below the thin-page threshold, followed so the posts are still found. So is every
// list in a language no post is written in: it shows the ones of the other list
export const listingMetadata = ({ indexable = true, ...input }: CardInput & { indexable?: boolean }): Metadata => ({
  title: input.title,
  description: input.description || undefined,
  alternates: pageAlternates(input.locale, input.path, input.siteName),
  ...(indexable && input.locale === contentLocale ? {} : { robots: { index: false, follow: true } }),
  ...card(input),
});

// The cover as one image: its widest variant in the format every browser reads, with that variant's size
const coverImage = (cover: Cover) => ({ url: cover.fallback.src, width: cover.width, height: cover.height });

// The share image is the card generated at publish time (1200 by 630 JPEG), made for previews. The card is best effort, so a post whose card failed
// falls back to its cover; with neither the post says nothing about an image, and X gets the small summary card instead of a large one with nothing in it
const shareImage = (post: PostDetail) => {
  if (post.ogImageUrl) return { url: post.ogImageUrl, width: 1200, height: 630, type: 'image/jpeg', alt: post.title };
  return post.cover ? { ...coverImage(post.cover), alt: post.cover.alt || post.title } : undefined;
};

export const postMetadata = (post: PostDetail, { locale, path, siteName }: { locale: Locale; path: string; siteName: string }): Metadata => {
  const section = post.terms.find((term) => term.primary)?.name;
  const share = shareImage(post);
  const image = share ? [share] : undefined;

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

// Shared node ids, so a post, a listing and a profile name the same entities: the blog is its index's address, a person their profile's
const personId = (profileUrl: string) => `${profileUrl}#person`;
type BlogNode = { name: string; url: string };
const blogNode = ({ name, url }: BlogNode) => ({ '@type': 'Blog', '@id': `${url}#blog`, name, url });

type PostMarkup = { locale: Locale; absolute: Absolute; authorPath: (handle: string) => string; path: string; publisher: { name: string; url: string }; blog: BlogNode };

// The image is the cover: Google asks for a picture of the content, not one with text on it, and the card has the title drawn over the art. The card
// stands in only for a post without a cover
export const postStructuredData = (post: PostDetail, { locale, absolute, authorPath, path, publisher, blog }: PostMarkup) => ({
  '@context': 'https://schema.org',
  '@type': 'BlogPosting',
  headline: post.title,
  description: post.summary,
  url: absolute(path),
  image: post.cover ? [{ '@type': 'ImageObject', ...coverImage(post.cover) }] : post.ogImageUrl ? [post.ogImageUrl] : undefined,
  datePublished: post.publishedAt.toISOString(),
  dateModified: post.updatedAt.toISOString(),
  // Every author on the page, each in its own object, linking to the page their name links to; the id is the Person of that page's ProfilePage
  author: post.authors.map(({ displayName, handle }) => {
    const url = absolute(authorPath(handle));
    return { '@type': 'Person', '@id': personId(url), name: displayName, url };
  }),
  inLanguage: locale,
  mainEntityOfPage: { '@type': 'WebPage', '@id': absolute(path) },
  isPartOf: blogNode(blog),
  publisher: { '@type': 'Organization', ...publisher },
  articleSection: post.terms.find((term) => term.primary)?.name,
  keywords: post.terms.filter((term) => term.kind === 'topic').map((term) => term.name),
  contentLocation: post.terms.filter((term) => term.kind === 'territory').map((term) => ({ '@type': 'AdministrativeArea', name: term.name })),
});

// An author's page is their profile: the Person is what the page shows and nothing more (the name, and the bio when they wrote one). No image,
// since the page shows none and Google asks for no placeholder
export const profilePage = (author: AuthorProfile, { locale, url }: { locale: Locale; url: string }) => ({
  '@context': 'https://schema.org',
  '@type': 'ProfilePage',
  '@id': url,
  url,
  inLanguage: locale,
  mainEntity: { '@type': 'Person', '@id': personId(url), name: author.displayName, url, ...(author.bio ? { description: author.bio } : {}) },
});

type CollectionInput = { name: string; description: string; url: string; locale: Locale; blog: BlogNode; place?: string };

// A listing (the index, a topic, a territory) is a collection of the blog's posts. A territory's page is about that place, the same
// AdministrativeArea a post names in contentLocation
export const collectionPage = ({ name, description, url, locale, blog, place }: CollectionInput) => ({
  '@context': 'https://schema.org',
  '@type': 'CollectionPage',
  '@id': url,
  url,
  name,
  description: description || undefined,
  inLanguage: locale,
  isPartOf: blogNode(blog),
  ...(place ? { about: { '@type': 'AdministrativeArea', name: place } } : {}),
});
