import type { Cover } from './dto';
import styles from './cover-picture.module.css';

// A plain <picture> from the processed variants (already encoded and sized by the media step), so next/image's optimizer and its client
// component have nothing to add. On a post it is the page's biggest picture and sits at the top: eager and high priority. A list says how wide
// it draws its own, and which one is at the top. It fills its place, as a card's does, unless `fill` is off: then it is as large as its width and height
// say, or as its place when that is smaller (the post's own page, article-opening.tsx)
// `name` is the post's id: the same picture on a list and on the post, which the browser moves from one to the other (blog/transitions.css)
type CoverPictureProps = { cover: Cover; id?: string; name?: string; sizes: string; eager?: boolean; fill?: boolean; className?: string };

export const CoverPicture = ({ cover, id, name, sizes, eager = true, fill = true, className = '' }: CoverPictureProps) => (
  <picture>
    {cover.sources.map(({ type, srcSet }) => (
      <source key={type} type={type} srcSet={srcSet} sizes={sizes} />
    ))}
    <img
      id={id}
      src={cover.fallback.src}
      srcSet={cover.fallback.srcSet}
      sizes={sizes}
      width={cover.width}
      height={cover.height}
      alt={cover.alt}
      data-cover={name && `cover-${name}`}
      decoding="async"
      loading={eager ? 'eager' : 'lazy'}
      fetchPriority={eager ? 'high' : 'auto'}
      className={`${styles.cover} ${fill ? styles.fill : styles.fit} ${className}`}
    />
  </picture>
);
