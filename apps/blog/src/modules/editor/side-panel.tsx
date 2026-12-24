'use client';

import { CloseButton, Drawer } from '@mantine/core';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Sheet } from './sheet';
import styles from './side-panel.module.css';
import { useCompact } from './use-compact';

type Props = { opened: boolean; wide: boolean; title: string; onClose: () => void; children: ReactNode };

// What goes with the text and is not the text: beside the sheet where there is room, over it where there is not, and from the bottom on a phone
export const SidePanel = ({ opened, wide, title, onClose, children }: Props) => {
  const t = useTranslations('Editor.actions');
  const compact = useCompact();
  // `onClose` says where the focus goes. Mantine's own return comes 10 ms later and would take it out of the text again, with the first letters
  const shared = { opened, onClose, title, returnFocus: false };
  if (compact) return <Sheet {...shared}>{children}</Sheet>;
  if (!wide) return <Drawer {...shared} position="right">{children}</Drawer>;

  return (
    opened && (
      <aside className={styles.panel} aria-label={title}>
        <div className={styles.head}>
          <h2 className="t-title">{title}</h2>
          <CloseButton aria-label={t('close')} onClick={onClose} />
        </div>
        {children}
      </aside>
    )
  );
};
