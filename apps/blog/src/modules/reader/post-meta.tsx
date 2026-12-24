import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { paths } from '@/shared/paths';
import type { Byline } from './dto';
import styles from './post-meta.module.css';

type PostMetaProps = { authors?: Byline[]; publishedAt: Date; updatedAt?: Date; minutes?: number; labelled?: boolean; compact?: boolean };

// "Por Ana, Luis y Carla · 3 de diciembre de 2026 · 4 min de lectura": each name links to its author page, in the locale's list and date formats (`compact`: "3 dic 2026", for a card). The post's own
// page adds "Actualizado el …" when the last publish fell on another day than the first, and only then says which date is which. A card under a post names no authors
export const PostMeta = ({ authors = [], publishedAt, updatedAt, minutes, labelled = false, compact = false }: PostMetaProps) => {
  const locale = useLocale();
  const t = useTranslations('Post');
  const format = useFormatter();
  const links = authors.map(({ id, handle, displayName }) => (
    <a key={id} href={paths.author(locale, handle)}>
      {displayName}
    </a>
  ));
  const date = (value: Date) => format.dateTime(value, { dateStyle: compact ? 'medium' : 'long' });
  const showUpdated = updatedAt !== undefined && date(updatedAt) !== date(publishedAt);

  return (
    <p className={`${styles.meta} ${labelled ? styles.labelled : ''} t-body-sm`}>
      {links.length > 0 && (
        <span>
          {t('by')} {format.list(links)}
        </span>
      )}
      <span>
        {labelled && showUpdated && `${t('publishedOn')} `}
        <time dateTime={publishedAt.toISOString()}>{date(publishedAt)}</time>
      </span>
      {minutes !== undefined && (
        <span>
          <span aria-hidden="true">{t('minutes', { minutes })}</span>
          <span className={styles.spoken}>{t('minutesSpoken', { minutes })}</span>
        </span>
      )}
      {showUpdated && (
        <span>
          {t('updatedOn')} <time dateTime={updatedAt.toISOString()}>{date(updatedAt)}</time>
        </span>
      )}
    </p>
  );
};
