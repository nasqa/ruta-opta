import styles from './article-cover.module.css';
import { CoverPicture } from './cover-picture';
import type { Cover } from './dto';
import { shapeOf } from './picture-shape';
import shapes from './picture-shape.module.css';

// The cover on the post's own page, a child of .reading-grid. A landscape one is wider than the text, the same on both sides; any other takes the text's
// column. Whichever it is, it is seen whole without scrolling and is never cropped
export const ArticleCover = ({ cover, name }: { cover: Cover; name?: string }) => {
  const shape = shapeOf(cover.width, cover.height);
  const wide = shape === 'landscape';

  return (
    <div className={`${styles.frame} ${shapes[shape]}`} data-measure={wide ? 'wide' : undefined}>
      <CoverPicture cover={cover} name={name} sizes={wide ? undefined : '(min-width: 45em) 648px, 100vw'} />
    </div>
  );
};
