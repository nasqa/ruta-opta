import type { ReactNode } from 'react';
import styles from './article-opening.module.css';
import { CoverPicture } from './cover-picture';
import type { Cover } from './dto';
import { coverPlace } from './picture-shape';

// How a post opens, on its page and in the desk's preview: its words (the trail, the title, who and when) and its cover, a child of .reading-grid as wide
// as the page. The words come first in the document; where the cover is drawn depends on its shape and on the screen (article-opening.module.css)
export const ArticleOpening = ({ cover, name, children }: { cover: Cover | null; name?: string; children: ReactNode }) => {
  const place = cover && coverPlace(cover.width, cover.height);

  return (
    <div className={`${styles.opening} reading-grid`} data-measure="wide">
      <div className={styles.words}>{children}</div>
      {cover && place && (
        // data-bleed: the page gives up its top margin on a phone, where this cover lies against the header
        <div className={`${styles.frame} ${place.place === 'beside' ? styles.beside : ''} ${place.tall ? styles.tall : styles.bleed}`} data-measure={place.place === 'wide' ? 'wide' : undefined} data-bleed={place.tall ? undefined : ''}>
          <CoverPicture cover={{ ...cover, width: place.width, height: place.height }} name={name} sizes={place.sizes} fill={false} />
        </div>
      )}
    </div>
  );
};
