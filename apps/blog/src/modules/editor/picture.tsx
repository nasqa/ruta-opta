'use client';

import { Image } from '@mantine/core';
import { IconPhotoOff } from '@tabler/icons-react';
import { useCallback, useState } from 'react';
import styles from './picture.module.css';
import { iconSize } from './sheet';

export type PictureSize = { width: number; height: number };
type Props = {
  src: string | undefined;
  alt: string;
  // Of the file, when it is known: the box has these proportions before the file arrives, and if it never does
  size?: PictureSize;
  // `wide` is as wide as its place, `own` no larger than the file and no taller than the text is wide, and `crop` leaves the box to the class
  fit: 'wide' | 'own' | 'crop';
  // What is said when it does not load, where there is room for words
  missing?: string;
  className?: string;
  mediaId?: string;
  testId?: string;
  lazy?: boolean;
  // The part a photo of the text is dragged by
  handle?: boolean;
};

const usual: PictureSize = { width: 960, height: 640 };

// A picture of the desk, which keeps its place. The box is a canvas nobody draws on: the one element that takes its size from two attributes as an image does, with
// or without a file. The image lies over it, and so does what is said when there is none
export const Picture = ({ src, alt, size, fit, missing, className = '', mediaId, testId, lazy, handle }: Props) => {
  const [seen, setSeen] = useState<{ src: string; failed: boolean; size: PictureSize } | null>(null);
  const now = seen !== null && seen.src === src ? seen : null;
  const read = (image: HTMLImageElement, of: string) => setSeen({ src: of, failed: image.naturalWidth === 0, size: { width: image.naturalWidth, height: image.naturalHeight } });
  // It may have arrived, or failed, before the page had its handlers
  const early = useCallback((image: HTMLImageElement | null) => void (image?.complete && src && read(image, src)), [src]);
  const state = !src || now?.failed ? 'failed' : now ? 'ready' : 'loading';
  const { width, height } = size ?? (now && !now.failed ? now.size : usual);

  return (
    <span className={`${styles.frame} ${className}`} data-picture={state} data-fit={fit} data-drag-handle={handle || undefined}>
      {fit !== 'crop' && <canvas className={styles.size} width={width} height={height} aria-hidden="true" />}
      <Image
        ref={early}
        className={styles.image}
        src={src}
        alt={alt}
        loading={lazy ? 'lazy' : undefined}
        draggable={handle ? false : undefined}
        data-media-id={mediaId}
        data-testid={testId}
        onLoad={(event) => src && read(event.currentTarget, src)}
        onError={(event) => src && read(event.currentTarget, src)}
      />
      {state === 'failed' && (
        <span className={styles.failed}>
          <span className={`${styles.words} t-body-sm`} data-missing-words>
            <IconPhotoOff size={iconSize} aria-hidden="true" />
            {missing && <span>{missing}</span>}
          </span>
        </span>
      )}
    </span>
  );
};
