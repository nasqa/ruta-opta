'use client';

import { Button, Image, Progress, TextInput } from '@mantine/core';
import { useTranslations } from 'next-intl';
import { type DragEvent, useState } from 'react';
import { limits } from './constants';
import type { EditorCover } from './dto';
import { usePhoto } from './photo-context';
import type { PhotoStore } from './photo-store';
import styles from './sheet-cover.module.css';

type Props = {
  cover: EditorCover | null;
  // The name of a cover that is still going up
  pending: string | null;
  store: PhotoStore;
  disabled: boolean;
  onPick: () => void;
  onDrop: (file: File) => void;
  onAlt: (alt: string) => void;
  onRemove: () => void;
};

export const SheetCover = ({ cover, pending, store, disabled, onPick, onDrop, onAlt, onRemove }: Props) => {
  const t = useTranslations('Editor.cover');
  const photo = usePhoto(store, pending);
  const [over, setOver] = useState(false);
  const drop = (event: DragEvent) => {
    setOver(false);
    const file = [...event.dataTransfer.files].find((each) => each.type.startsWith('image/'));
    if (!file || disabled) return;
    event.preventDefault();
    onDrop(file);
  };
  const zone = {
    'data-over': over || undefined,
    onDragOver: (event: DragEvent) => {
      if (disabled || !event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      setOver(true);
    },
    onDragLeave: () => setOver(false),
    onDrop: drop,
  };
  const shown = pending ?? cover?.src;

  if (!shown) {
    return disabled ? null : (
      <button type="button" className={`${styles.empty} t-body-md`} onClick={onPick} {...zone}>
        {t('add')}
      </button>
    );
  }

  return (
    <div className={styles.cover} {...zone}>
      <Image className={styles.image} src={shown} alt={cover?.alt ?? ''} data-testid="cover" />
      {photo?.status === 'uploading' && <Progress value={photo.percent} aria-label={t('uploading')} />}
      {photo?.status === 'error' && (
        <p role="alert" className={`${styles.failed} t-body-sm`}>
          {photo.message}
        </p>
      )}
      {cover && !pending && <TextInput size="sm" aria-label={t('alt')} placeholder={t('altPlaceholder')} maxLength={limits.alt} value={cover.alt} disabled={disabled} data-cover-alt="" onChange={(event) => onAlt(event.currentTarget.value)} />}
      {!disabled && (
        <span className={styles.actions}>
          <Button type="button" size="compact-sm" variant="default" onClick={onPick}>
            {t('change')}
          </Button>
          <Button type="button" size="compact-sm" variant="default" onClick={onRemove}>
            {t('remove')}
          </Button>
        </span>
      )}
    </div>
  );
};
