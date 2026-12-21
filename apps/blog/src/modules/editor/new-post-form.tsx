'use client';

import { Button, TextInput } from '@mantine/core';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { type NewPostState, createPost } from './actions';
import { limits } from './constants';
import styles from './post-editor.module.css';

const initial: NewPostState = { error: null };

export const NewPostForm = () => {
  const t = useTranslations('Editor.new');
  const [state, action, pending] = useActionState(createPost, initial);

  return (
    <form action={action} className={styles.dialog}>
      <TextInput name="title" label={t('label')} maxLength={limits.title} required data-autofocus error={state.error ? t(`errors.${state.error}`) : undefined} />
      <div className={styles.row}>
        <Button type="submit" loading={pending}>
          {t('submit')}
        </Button>
      </div>
    </form>
  );
};
