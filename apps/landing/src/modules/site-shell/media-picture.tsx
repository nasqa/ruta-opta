import { photoCrop, photoUrl, type PhotoId } from './media';
import styles from './media-picture.module.css';

type MediaPictureProps = {
  id: PhotoId;
  crop: string;
  // A second crop for a media query, for a slot whose shape changes with the layout
  art?: { crop: string; media: string };
  sizes: string;
  alt: string;
  className?: string;
};

const formats = [
  ['avif', 'image/avif'],
  ['webp', 'image/webp'],
] as const;

// A photo from the media host as a plain <picture>: no image optimizer, no client JS. The frame is tinted until the file arrives,
// and the slot's class gives it its shape, so nothing moves when it does
export const MediaPicture = ({ id, crop, art, sizes, alt, className }: MediaPictureProps) => {
  const srcSet = (name: string, ext: string) => photoCrop(id, name).widths.map((width) => `${photoUrl(id, name, width, ext)} ${width}w`).join(', ');
  const main = photoCrop(id, crop);
  const artCrop = art && photoCrop(id, art.crop);
  const fallback = main.widths.find((width) => width >= 768) ?? main.width;

  return (
    <picture className={className ? `${styles.picture} ${className}` : styles.picture}>
      {art &&
        artCrop &&
        [...formats, ['jpg', 'image/jpeg'] as const].map(([ext, type]) => (
          <source key={`art-${ext}`} media={art.media} type={type} srcSet={srcSet(art.crop, ext)} sizes={sizes} width={artCrop.width} height={artCrop.height} />
        ))}
      {formats.map(([ext, type]) => (
        <source key={ext} type={type} srcSet={srcSet(crop, ext)} sizes={sizes} />
      ))}
      <img
        src={photoUrl(id, crop, fallback, 'jpg')}
        srcSet={srcSet(crop, 'jpg')}
        sizes={sizes}
        width={main.width}
        height={main.height}
        alt={alt}
        loading="lazy"
        decoding="async"
      />
    </picture>
  );
};
