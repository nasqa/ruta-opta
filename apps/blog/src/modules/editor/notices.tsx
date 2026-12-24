'use client';

import { CloseButton } from '@mantine/core';
import { useTranslations } from 'next-intl';
import styles from './notices.module.css';

type Props = { problem: string | null; notice: string | null; onClose?: () => void };

// What the screen has to say, under the bars and over the text: it is read wherever the writer is in a long post, and with the keyboard open. The status is in the
// page before it has anything to say, or a screen reader would miss the first one
export const Notices = ({ problem, notice, onClose }: Props) => {
  const t = useTranslations('Editor.actions');
  const close = onClose && <CloseButton aria-label={t('close')} onClick={onClose} />;

  return (
    <div className={styles.place}>
      {problem && (
        <div role="alert" className={`${styles.card} t-body-md`} data-problem="">
          <span>{problem}</span>
          {close}
        </div>
      )}
      <div role="status" className={notice ? `${styles.card} t-body-md` : undefined}>
        {notice && (
          <>
            <span>{notice}</span>
            {close}
          </>
        )}
      </div>
    </div>
  );
};
