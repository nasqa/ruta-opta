import { useTranslations } from 'next-intl';
import styles from './pagination.module.css';

type PaginationProps = { page: number; pageCount: number; hrefOf: (page: number) => string };

// Real links to real URLs (/pagina/2): a crawler follows them and a reader needs no script. Nothing renders for a single page
export const Pagination = ({ page, pageCount, hrefOf }: PaginationProps) => {
  const t = useTranslations('Pagination');
  if (pageCount <= 1) return null;

  return (
    <nav aria-label={t('label')} className={styles.pagination}>
      {page > 1 ? (
        <a href={hrefOf(page - 1)} rel="prev" className={`${styles.step} t-label`}>
          {t('newer')}
        </a>
      ) : (
        <span aria-hidden="true" />
      )}
      <p className="t-body-sm">{t('position', { page, count: pageCount })}</p>
      {page < pageCount ? (
        <a href={hrefOf(page + 1)} rel="next" className={`${styles.step} ${styles.end} t-label`}>
          {t('older')}
        </a>
      ) : (
        <span aria-hidden="true" />
      )}
    </nav>
  );
};
