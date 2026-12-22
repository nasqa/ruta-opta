import { Skeleton } from '@mantine/core';
import styles from './sheet-skeleton.module.css';

export const SheetSkeleton = () => (
  <div aria-hidden="true">
    <div className={styles.bar} />
    <div className={styles.sheet}>
      <Skeleton height="var(--space-9)" />
      <Skeleton height="var(--space-7)" />
      <Skeleton height="var(--space-9)" />
    </div>
  </div>
);
