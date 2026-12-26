import type { Metadata } from 'next';
import type { Locale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { notFound, permanentRedirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { ActionLink, Breadcrumb, JsonLd, Pagination, PostList, breadcrumbList, collectionPage, listingMetadata, type Crumb } from '@/modules/reader';
import { findCurrentSlug, getTermBySlug, listTermPosts, type TermPage } from '@/modules/reader/server';
import { siteUrl } from '@/shared/env';
import { paths } from '@/shared/paths';
import styles from '../[slug]/_components/view.module.css';

type Kind = TermPage['kind'];

const absolute = (path: string) => new URL(path, siteUrl()).href;
const termPath = (kind: Kind, locale: Locale, slug: string, page = 1) => (kind === 'topic' ? paths.topic(locale, slug, page) : paths.territory(locale, slug, page));

// A slug the topic or territory once had answers ONE 308 to its current page (the same page number), never a chain: findCurrentSlug resolves
// old to current in one lookup, and the redirect is thrown here, outside the cache
const termOrRedirect = async (kind: Kind, slug: string, locale: Locale, page: number) => {
  const term = await getTermBySlug(locale, kind, slug);
  if (term) return term;
  const current = await findCurrentSlug(locale, kind, slug);

  return current ? permanentRedirect(termPath(kind, locale, current, page)) : notFound();
};

// /pagina/1 is a second address for the term's own page: one 308 to it, resolved from whatever slug came in, so an old slug does not take two hops
// (and a slug that names nothing is a 404, not a redirect to one)
export const firstPageOf = async (kind: Kind, slug: string, locale: Locale) => {
  const term = await termOrRedirect(kind, slug, locale, 1);

  return permanentRedirect(termPath(kind, locale, term.slug));
};

// Fewer than three posts: the page exists for the readers who follow a link to it, but search engines are told to leave it out (noindex,
// follow, so the posts it links to are still found) and it is not in the sitemap
export const termMetadata = async (kind: Kind, slug: string, locale: Locale, page: number): Promise<Metadata> => {
  const term = await getTermBySlug(locale, kind, slug);
  if (!term) return {};
  const [t, tSite, tPagination] = await Promise.all([getTranslations('Term'), getTranslations('Site'), getTranslations('Pagination')]);

  return listingMetadata({
    title: page === 1 ? term.name : tPagination('titled', { title: term.name, page }),
    description: term.description || t(`${kind}Intro`, { name: term.name }),
    path: termPath(kind, locale, term.slug, page),
    locale,
    siteName: tSite('name'),
    indexable: term.indexable,
  });
};

export const TermView = async ({ kind, slug, locale, page }: { kind: Kind; slug: string; locale: Locale; page: number }) => {
  const term = await termOrRedirect(kind, slug, locale, page);
  const [t, tIndex, tSite, { posts, pageCount }] = await Promise.all([getTranslations('Term'), getTranslations('BlogIndex'), getTranslations('Site'), listTermPosts(locale, term.id, page)]);
  if (page > pageCount) notFound();
  // A name nobody has translated is in the language of the posts
  const lang = term.locale === locale ? undefined : term.locale;
  const named = { name: term.name, term: (name: ReactNode) => <span lang={lang}>{name}</span> };
  const crumbs: Crumb[] = [{ name: tIndex('title'), href: paths.index(locale) }, { name: term.name, lang }];
  const collection = collectionPage({
    name: term.name,
    // The same description as the page's metadata
    description: term.description || t(`${kind}Intro`, { name: term.name }),
    url: absolute(termPath(kind, locale, term.slug, page)),
    locale,
    blog: { name: tSite('name'), url: absolute(paths.index(locale)) },
    place: kind === 'territory' ? term.name : undefined,
  });

  return (
    <section className={styles.view}>
      <JsonLd data={collection} />
      <JsonLd data={breadcrumbList(crumbs, absolute)} />
      <Breadcrumb crumbs={crumbs} />
      <header className={styles.head}>
        <p className={`${styles.meta} t-overline`}>{t(kind)}</p>
        <h1 lang={lang} className="story-title">
          {term.name}
        </h1>
        {term.description && <p lang={lang} className="t-body-lg">{term.description}</p>}
      </header>
      <h2 className="t-heading-md">{t.rich('postsHeading', named)}</h2>
      {posts.length > 0 ? <PostList posts={posts} /> : <p className="t-body-lg">{t.rich('empty', named)}</p>}
      <Pagination page={page} pageCount={pageCount} hrefOf={(target) => termPath(kind, locale, term.slug, target)} />
      <ActionLink href={paths.index(locale)}>{t('all')}</ActionLink>
    </section>
  );
};
