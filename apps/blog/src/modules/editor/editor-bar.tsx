'use client';

import { IconChevronLeft } from '@tabler/icons-react';
import { useTranslations } from 'next-intl';
import type { MouseEvent, ReactNode } from 'react';
import type { DeskPost } from './dto';
import styles from './editor-bar.module.css';
import { PostState } from './post-state';
import { iconSize } from './sheet';

type Props = {
  back: string;
  onBack?: (event: MouseEvent<HTMLAnchorElement>) => void;
  status: DeskPost['status'];
  // It is out, and there is something its readers do not see yet
  changed?: boolean;
  // What is said beside the state: that everything is saved, how long the text is
  children?: ReactNode;
  actions: ReactNode;
  // The rows under it that stay in view with it: the toolbar, the search
  tools?: ReactNode;
};

// One row at every width: the way back, the state of the post and what can be done with it. On a phone the state and what is beside it are two short lines
export const EditorBar = ({ back, onBack, status, changed = false, children, actions, tools }: Props) => {
  const t = useTranslations('Editor');

  return (
    <div className={styles.top}>
      <header className={styles.bar}>
        <a className={`${styles.back} t-label`} href={back} aria-label={t('actions.back')} onClick={onBack}>
          <IconChevronLeft size={iconSize} aria-hidden="true" />
          <span className={styles.backName}>{t('actions.back')}</span>
        </a>
        <div className={styles.meta}>
          <PostState status={status} changed={changed && t('changedWhole')}>
            {t(`status.${changed ? 'changed' : status}`)}
          </PostState>
          {children}
        </div>
        <span className={styles.end}>{actions}</span>
      </header>
      {tools}
    </div>
  );
};
