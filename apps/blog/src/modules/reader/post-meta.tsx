import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { paths } from '@/shared/paths';
import type { Byline } from './dto';
import styles from './post-meta.module.css';

// "Por Ana, Luis y Carla · 3 de diciembre de 2026": each name links to its author page, in the locale's list and date formats
export const PostMeta = ({ authors, publishedAt }: { authors: Byline[]; publishedAt: Date }) => {
  const locale = useLocale();
  const t = useTranslations('Post');
  const format = useFormatter();
  const links = authors.map(({ id, handle, displayName }) => (
    <a key={id} href={paths.author(locale, handle)}>
      {displayName}
    </a>
  ));

  return (
    <p className={`${styles.meta} t-body-sm`}>
      <span>{t('by')} {format.list(links)}</span>
      <time dateTime={publishedAt.toISOString()}>{format.dateTime(publishedAt, { dateStyle: 'long' })}</time>
    </p>
  );
};
