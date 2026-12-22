'use client';

import { Button, CopyButton, TextInput } from '@mantine/core';
import { useTranslations } from 'next-intl';
import styles from './team.module.css';

// The one-time link of an invitation, to copy: on the screen as well, for a browser that does not let a page write to the clipboard
export const InviteLink = ({ link, label }: { link: string; label: string }) => {
  const t = useTranslations('Team.link');

  return (
    <div role="status" className={styles.link}>
      <TextInput className={styles.email} label={label} value={link} readOnly onFocus={(event) => event.currentTarget.select()} />
      <CopyButton value={link}>
        {({ copied, copy }) => (
          <Button type="button" variant="default" onClick={copy}>
            {copied ? t('copied') : t('copy')}
          </Button>
        )}
      </CopyButton>
    </div>
  );
};
