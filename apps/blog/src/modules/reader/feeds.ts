import type { FeedEntry, SitemapEntry } from './dto';

// XML 1.0 forbids most control characters even escaped; dropping them keeps one odd character in a title from making the whole document
// invalid for every reader's feed app
const escapeXml = (value: string) =>
  value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

type FeedInput = {
  title: string;
  description: string;
  language: string;
  entries: FeedEntry[];
  selfPath: string;
  homePath: string;
  postPath: (slug: string) => string;
  absolute: (path: string) => string;
};

// RSS 2.0 with the newest posts' summaries (the body stays on the site, where the reader can share, react and find more). Dates are RFC 822,
// which Date#toUTCString writes. The guid is the permalink: a renamed post has a new one, so readers see it as new, which the 308 would
// otherwise hide
export const rssFeed = ({ title, description, language, entries, selfPath, homePath, postPath, absolute }: FeedInput) => {
  const items = entries.map((entry) => {
    const link = absolute(postPath(entry.slug));

    return [
      '<item>',
      `<title>${escapeXml(entry.title)}</title>`,
      `<link>${escapeXml(link)}</link>`,
      `<guid isPermaLink="true">${escapeXml(link)}</guid>`,
      `<pubDate>${entry.publishedAt.toUTCString()}</pubDate>`,
      `<description>${escapeXml(entry.summary)}</description>`,
      ...entry.authors.map(({ displayName }) => `<dc:creator>${escapeXml(displayName)}</dc:creator>`),
      '</item>',
    ].join('');
  });
  const newest = entries.reduce<Date | null>((latest, entry) => (!latest || entry.updatedAt > latest ? entry.updatedAt : latest), null);

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel>',
    `<title>${escapeXml(title)}</title>`,
    `<link>${escapeXml(absolute(homePath))}</link>`,
    `<description>${escapeXml(description)}</description>`,
    `<language>${escapeXml(language)}</language>`,
    ...(newest ? [`<lastBuildDate>${newest.toUTCString()}</lastBuildDate>`] : []),
    `<atom:link href="${escapeXml(absolute(selfPath))}" rel="self" type="application/rss+xml"/>`,
    ...items,
    '</channel></rss>',
  ].join('');
};

type SitemapInput = { entries: SitemapEntry[]; pathOf: (entry: SitemapEntry) => string; absolute: (path: string) => string };

const imageTags = (images: string[] = []) => images.map((src) => `<image:image><image:loc>${escapeXml(src)}</image:loc></image:image>`).join('');

// The sitemap protocol's urlset with Google's image extension: the covers live on the media host, another domain, which an image sitemap may name.
// With no entries it is a valid, empty urlset (what the route answers while indexing is off)
export const sitemapXml = ({ entries, pathOf, absolute }: SitemapInput) =>
  [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
    ...entries.map(
      (entry) =>
        `<url><loc>${escapeXml(absolute(pathOf(entry)))}</loc>${entry.lastModified ? `<lastmod>${entry.lastModified.toISOString()}</lastmod>` : ''}${imageTags(entry.images)}</url>`,
    ),
    '</urlset>',
  ].join('');
