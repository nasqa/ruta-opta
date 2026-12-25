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
      {/* The browser draws the page for the first time once the cover is in it, however slowly the page arrives: a cover that comes later does not travel
          from the list (blog/transitions.css), and on a phone or beside the title it pushes away words that are already being read. React takes the link
          to the head, the only place where it holds; a browser that does not know it goes on.
          The id is the image's own, not its frame's: Chromium stops waiting at the opening tag, when the frame is still empty */}
      {cover && name && <link rel="expect" href="#cover" blocking="render" />}
      <div className={styles.words}>{children}</div>
      {cover && place && (
        // data-bleed: the page gives up its top margin on a phone, where this cover lies against the header
        <div className={`${styles.frame} ${place.place === 'beside' ? styles.beside : ''} ${place.tall ? styles.tall : styles.bleed}`} data-measure={place.place === 'wide' ? 'wide' : undefined} data-bleed={place.tall ? undefined : ''}>
          <CoverPicture cover={{ ...cover, width: place.width, height: place.height }} id={name && 'cover'} name={name} sizes={place.sizes} fill={false} />
        </div>
      )}
    </div>
  );
};
