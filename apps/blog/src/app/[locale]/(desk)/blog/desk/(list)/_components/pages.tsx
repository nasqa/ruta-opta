import { ActionIcon, Select } from '@mantine/core';
import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react';
import { useTranslations } from 'next-intl';
import styles from './pages.module.css';
import { isSize, type Size, sizes } from './view';

type Props = { page: number; pages: number; from: number; to: number; total: number; size: Size; onPage: (page: number) => void; onSize: (size: Size) => void };

// Which posts are in sight and of how many, always; and how to go to the others, when there are more than the smallest page holds. A phone has no room for the size of
// the page, which is a desk's concern: it keeps the figures and the two arrows
export const Pages = ({ page, pages, from, to, total, size, onPage, onSize }: Props) => {
  const t = useTranslations('Desk.pages');
  // At either end the button does nothing but keeps the focus, which a disabled one would drop
  const arrow = (name: 'previous' | 'next', to: number) => {
    const Icon = name === 'previous' ? IconChevronLeft : IconChevronRight;
    const off = to < 1 || to > pages;

    return (
      <ActionIcon className={styles.arrow} type="button" variant="subtle" color="gray" size="lg" aria-label={t(name)} aria-disabled={off || undefined} data-disabled={off || undefined} onClick={() => !off && onPage(to)}>
        <Icon size={20} aria-hidden="true" />
      </ActionIcon>
    );
  };

  return (
    <div className={`${styles.pages} t-body-sm`}>
      {total > sizes[0] && (
        <div className={styles.size}>
          <span aria-hidden="true">{t('size')}</span>
          <Select
            className={styles.select}
            size="xs"
            aria-label={t('size')}
            data={sizes.map(String)}
            value={String(size)}
            allowDeselect={false}
            onChange={(chosen) => {
              const next = Number(chosen);
              if (isSize(next)) onSize(next);
            }}
          />
        </div>
      )}
      <p role="status" className={styles.range}>
        {t('range', { from, to, total })}
      </p>
      {total > sizes[0] && (
        <nav aria-label={t('label')} className={styles.arrows}>
          {arrow('previous', page - 1)}
          {arrow('next', page + 1)}
        </nav>
      )}
    </div>
  );
};
