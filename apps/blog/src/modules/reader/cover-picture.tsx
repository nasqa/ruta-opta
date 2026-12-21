import type { Cover } from './dto';
import styles from './cover-picture.module.css';

// A plain <picture> from the processed variants (already encoded and sized by the media step), so next/image's optimizer and its client
// component have nothing to add. It is the page's biggest picture and sits at the top: eager and high priority
export const CoverPicture = ({ cover }: { cover: Cover }) => {
  const sizes = '(min-width: 62em) 940px, 100vw';

  return (
    <picture>
      {cover.sources.map(({ type, srcSet }) => (
        <source key={type} type={type} srcSet={srcSet} sizes={sizes} />
      ))}
      <img
        src={cover.fallback.src}
        srcSet={cover.fallback.srcSet}
        sizes={sizes}
        width={cover.width}
        height={cover.height}
        alt={cover.alt}
        decoding="async"
        fetchPriority="high"
        className={styles.cover}
      />
    </picture>
  );
};
