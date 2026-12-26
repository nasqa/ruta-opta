'use client';

import { Drawer, Modal } from '@mantine/core';
import type { IconBold } from '@tabler/icons-react';
import { type ReactNode, useId } from 'react';
import styles from './sheet.module.css';
import { useCompact } from './use-compact';

export type Icon = typeof IconBold;
export const iconSize = 20;
// Beside small text
export const smallIcon = 16;

type Props = { opened: boolean; onClose: () => void; title: string; children: ReactNode; returnFocus?: boolean; size?: string };

// One question or one group of choices over the page: from the bottom on a phone, where the thumb is, and in the middle of a desktop
export const Sheet = ({ opened, onClose, title, children, returnFocus = true, size = 'md' }: Props) => {
  const compact = useCompact();
  const shared = { opened, onClose, title, returnFocus, children };

  return compact ? <Drawer {...shared} position="bottom" classNames={{ content: styles.content }} /> : <Modal {...shared} centered size={size} />;
};

// Entries that go together, two to a row, under the name they share
export const SheetGroup = ({ title, children }: { title?: string; children: ReactNode }) => {
  const id = useId();

  return (
    <div role={title && 'group'} aria-labelledby={title && id} className={styles.group}>
      {title && (
        <h3 id={id} className={`${styles.heading} t-label`}>
          {title}
        </h3>
      )}
      <div className={styles.grid}>{children}</div>
    </div>
  );
};

// `lang` is for a label in another language than the page's
type ItemProps = { icon: Icon; label: string; lang?: string; pressed?: boolean; off?: boolean; danger?: boolean; onClick: () => void };

// An entry of a sheet: the icon of the toolbar with its name beside it, tall enough for a thumb
export const SheetItem = ({ icon: Icon, label, lang, pressed, off, danger, onClick }: ItemProps) => (
  <button type="button" className={`${styles.item} t-body-md`} aria-pressed={pressed} disabled={off} data-danger={danger || undefined} onClick={onClick}>
    <Icon size={iconSize} aria-hidden="true" />
    <span lang={lang}>{label}</span>
  </button>
);
