'use client';

import { IconAlertTriangle, IconCheck } from '@tabler/icons-react';
import { useTranslations } from 'next-intl';
import styles from './photo-node.module.css';
import { smallIcon } from './sheet';

// On the corner of a picture: whether whoever cannot see it is told what it shows, in words and with a mark. Pressed, it opens the field
export const DescriptionBadge = ({ done, onOpen, ...rest }: { done: boolean; onOpen: () => void; 'data-missing': 'photo' | 'cover' | undefined }) => {
  const t = useTranslations('Editor.photo');
  const Icon = done ? IconCheck : IconAlertTriangle;

  return (
    <button type="button" data-opens className={`${styles.badge} t-body-sm`} data-done={done || undefined} onClick={onOpen} {...rest}>
      <Icon size={smallIcon} aria-hidden="true" />
      {t(done ? 'described' : 'undescribed')}
    </button>
  );
};
