import type { Metadata } from 'next';
import type { Locale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { notFound, permanentRedirect } from 'next/navigation';
import {
  ArticleOpening,
  Breadcrumb,
  JsonLd,
  PostList,
  PostMeta,
  TermLine,
  breadcrumbList,
  postMetadata as buildPostMetadata,
  postStructuredData,
  summaryLeads,
  type Crumb,
} from '@/modules/reader';
import { PostBody, findCurrentSlug, getPostBySlug, listRelatedPosts } from '@/modules/reader/server';
import { contentLocale } from '@/i18n/routing';
import { siteUrl } from '@/shared/env';
import { paths } from '@/shared/paths';
import { PostActions } from './post-actions';
import styles from './view.module.css';

const absolute = (path: string) => new URL(path, siteUrl()).href;

export const postMetadata = async (slug: string, locale: Locale): Promise<Metadata> => {
  const post = await getPostBySlug(locale, slug);
  if (!post) return {};
  const tSite = await getTranslations('Site');

  return buildPostMetadata(post, { locale, path: paths.post(locale, post.slug), siteName: tSite('name') });
};

// A slug the post once had answers ONE 308 to its current address, never a second hop: findCurrentSlug resolves old to current in one lookup.
// The redirect is thrown here, outside the cache: permanentRedirect inside a 'use cache' scope would lose its class when the cache stores the
// error. The old slugs are prerendered too (generateStaticParams), and a slug renamed after the build is looked up on the first request
const postOrRedirect = async (slug: string, locale: Locale) => {
  const post = await getPostBySlug(locale, slug);
  if (post) return post;
  const current = await findCurrentSlug(locale, 'post', slug);
  if (current) return permanentRedirect(paths.post(locale, current));
  if (locale === contentLocale) return notFound();
  // Not written in this language: ONE 308 to the post where it is written, from an old slug too
  const written = (await getPostBySlug(contentLocale, slug))?.slug ?? (await findCurrentSlug(contentLocale, 'post', slug));

  return written ? permanentRedirect(paths.post(contentLocale, written)) : notFound();
};

export const PostView = async ({ slug, locale }: { slug: string; locale: Locale }) => {
  const post = await postOrRedirect(slug, locale);
  const primary = post.terms.find((term) => term.primary);
  const [t, tIndex, tSite, related] = await Promise.all([
    getTranslations('Post'),
    getTranslations('BlogIndex'),
    getTranslations('Site'),
    listRelatedPosts(locale, post.id),
  ]);
  const path = paths.post(locale, post.slug);
  const blog = { name: tSite('name'), url: absolute(paths.index(locale)) };
  // The trail names the primary topic only when its page exists to be linked to (three posts or more)
  const crumbs: Crumb[] = [
    { name: tIndex('title'), href: paths.index(locale) },
    ...(primary?.live ? [{ name: primary.name, href: paths.topic(locale, primary.slug) }] : []),
    { name: post.title },
  ];

  return (
    <>
    <article className={`${styles.post} reading-grid`} data-full="">
      <JsonLd data={postStructuredData(post, { locale, absolute, authorPath: (handle) => paths.author(locale, handle), path, publisher: { name: t('publisher'), url: absolute('/') }, blog })} />
      <JsonLd data={breadcrumbList(crumbs, absolute)} />
      <ArticleOpening cover={post.cover} name={post.id}>
        <Breadcrumb crumbs={crumbs} />
        <header className={styles.head}>
          {/* The trail over it already names the primary topic when it has a page */}
          <TermLine format={t(`formats.${post.format}`)} terms={post.terms} inTrail={primary?.live ? primary.id : undefined} />
          <h1 className="story-title">{post.title}</h1>
          {summaryLeads(post.summary, post.body) && <p className={`${styles.summary} t-body-lg`}>{post.summary}</p>}
          <PostMeta authors={post.authors} publishedAt={post.publishedAt} updatedAt={post.updatedAt} minutes={post.minutes} labelled />
        </header>
      </ArticleOpening>
      {post.body ? <PostBody doc={post.body} images={post.images} /> : <p className="t-body-lg">{t('bodyRefused')}</p>}
      <PostActions postId={post.id} path={path} title={post.title} url={absolute(path)} />
    </article>
    {/* The post is over and this is the blog again: a surface of its own from edge to edge says so, with no line. Plain links to other posts, so every post leads on
        even while its topic is too thin to have a page */}
    <section data-band="" aria-labelledby="related-heading" className={styles.band}>
      <div className={styles.next}>
        <div className={styles.lead}>
          <h2 id="related-heading" className="t-heading-md">
            {t('related')}
          </h2>
          <a href={paths.index(locale)} className={`${styles.all} t-label`}>
            {t('all')}
          </a>
        </div>
        {related.length > 0 && <PostList posts={related} headingLevel={3} layout="related" />}
      </div>
    </section>
    </>
  );
};
