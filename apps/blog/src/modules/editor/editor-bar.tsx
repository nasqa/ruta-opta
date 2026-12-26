'use client';

import { IconChevronLeft } from '@tabler/icons-react';
import { useTranslations } from 'next-intl';
import type { MouseEvent, ReactNode } from 'react';
import { type Action, ActionsMenu } from './actions-menu';
import type { DeskPost } from './dto';
import styles from './editor-bar.module.css';
import { PostState } from './post-state';
import { iconSize } from './sheet';

// Light and dark, which another module draws and the route hands in: a button for the bar, and the same as a row for a phone's sheet
export type ThemeSlots = { button: ReactNode; row: ReactNode };
// The other language: its name in itself, and this same screen in it
export type OtherLanguage = { language: string; name: string; self: string; blank: string };
type Props = {
  back: string;
  onBack?: (event: MouseEvent<HTMLAnchorElement>) => void;
  status: DeskPost['status'];
  // It is out, and there is something its readers do not see yet
  changed?: boolean;
  // What is said beside the state: that everything is saved, how long the text is
  children?: ReactNode;
  theme: ThemeSlots;
  // Buttons of their own, where there is room for them
  actions?: ReactNode;
  // The rest, behind the "…". A phone always has it: the bar has no room there for the light and dark
  menu: { groups: Action[][]; about?: ReactNode; phoneOnly?: boolean };
  // The one thing to do next
  primary: ReactNode;
  // The rows under it that stay in view with it: the toolbar, the search
  tools?: ReactNode;
};

// One row at every width: the way back, the state of the post and what can be done with it. On a phone the state and what is beside it are two short lines
export const EditorBar = ({ back, onBack, status, changed = false, children, theme, actions, menu: { phoneOnly, ...menu }, primary, tools }: Props) => {
  const t = useTranslations('Editor');

  return (
    <div className={styles.top}>
      <header className={styles.bar}>
        <a className={`${styles.back} t-label`} href={back} aria-label={t('actions.back')} onClick={onBack}>
          <IconChevronLeft size={iconSize} aria-hidden="true" />
          <span className={styles.backName}>{t('actions.back')}</span>
        </a>
        <div className={styles.meta}>
          <PostState state={changed ? 'changed' : status} whole={changed ? t('changedWhole') : undefined}>
            {t(`status.${changed ? 'changed' : status}`)}
          </PostState>
          {children}
        </div>
        <div className={styles.end}>
          <span className={styles.onDesktop}>{theme.button}</span>
          {actions}
          <span className={phoneOnly ? styles.onPhone : styles.always}>
            <ActionsMenu name={t('actions.more')} {...menu} foot={theme.row} />
          </span>
          {primary}
        </div>
      </header>
      {tools}
    </div>
  );
};
