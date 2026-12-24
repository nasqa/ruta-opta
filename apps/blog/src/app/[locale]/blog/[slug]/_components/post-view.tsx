import type { Metadata } from 'next';
import type { Locale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { notFound, permanentRedirect } from 'next/navigation';
import {
  ActionLink,
  Breadcrumb,
  CoverPicture,
  JsonLd,
  PostList,
  PostMeta,
  TermChips,
  breadcrumbList,
  postMetadata as buildPostMetadata,
  postStructuredData,
  summaryLeads,
  type Crumb,
} from '@/modules/reader';
import { PostBody, findCurrentSlug, getPostBySlug, listRelatedPosts } from '@/modules/reader/server';
import { siteUrl } from '@/shared/env';
import { paths } from '@/shared/paths';
import { ReactionsSlot } from './reactions-slot';
import { ShareLinks } from './share-links';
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

  return current ? permanentRedirect(paths.post(locale, current)) : notFound();
};

// A portrait photo as wide as the page would be a screen and a half tall: it takes the text's column
const tall = { sizes: '(min-width: 42em) 648px, 100vw', className: `${styles.tall} t-body-lg` };

export const PostView = async ({ slug, locale }: { slug: string; locale: Locale }) => {
  const post = await postOrRedirect(slug, locale);
  const primary = post.terms.find((term) => term.primary);
  const [t, tIndex, tSite, related] = await Promise.all([
    getTranslations('Post'),
    getTranslations('BlogIndex'),
    getTranslations('Site'),
    listRelatedPosts(locale, post.id, primary?.id ?? null),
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
    <article className={styles.view}>
      <JsonLd data={postStructuredData(post, { locale, absolute, authorPath: (handle) => paths.author(locale, handle), path, publisher: { name: t('publisher'), url: absolute('/') }, blog })} />
      <JsonLd data={breadcrumbList(crumbs, absolute)} />
      <Breadcrumb crumbs={crumbs} />
      <header className={styles.head}>
        <p className={`${styles.meta} t-overline`}>{t(`formats.${post.format}`)}</p>
        <h1 className="story-title">{post.title}</h1>
        {summaryLeads(post.summary, post.body) && <p className={`${styles.summary} t-body-lg`}>{post.summary}</p>}
        <PostMeta authors={post.authors} publishedAt={post.publishedAt} updatedAt={post.updatedAt} minutes={post.minutes} labelled />
        <TermChips terms={post.terms} />
      </header>
      {post.cover && <CoverPicture cover={post.cover} name={post.id} {...(post.cover.height > post.cover.width && tall)} />}
      {post.body ? <PostBody doc={post.body} images={post.images} /> : <p className="t-body-lg">{t('bodyRefused')}</p>}
      <ReactionsSlot postId={post.id} path={path} />
      <ShareLinks title={post.title} url={absolute(path)} />
      {/* Plain links to other posts, so every post leads on even while its topic is too thin to have a page */}
      {related.length > 0 && (
        <section aria-labelledby="related-heading" className={styles.related}>
          <h2 id="related-heading" className="t-heading-md">
            {t('related')}
          </h2>
          <PostList posts={related} headingLevel={3} />
        </section>
      )}
      <ActionLink href={paths.index(locale)}>{t('all')}</ActionLink>
    </article>
  );
};
