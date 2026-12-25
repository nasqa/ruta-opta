'use client';

import { ActionIcon, Button, Progress, TextInput } from '@mantine/core';
import { IconPhoto, IconTrash } from '@tabler/icons-react';
import { useTranslations } from 'next-intl';
import { type DragEvent, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { limits } from './constants';
import { DescriptionBadge } from './description-badge';
import type { EditorCover } from './dto';
import { usePhoto } from './photo-context';
import photoStyles from './photo-node.module.css';
import type { PhotoStore } from './photo-store';
import { Picture } from './picture';
import { iconSize } from './sheet';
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

// The same as a photo of the text: the picture at rest, a badge for its description, and what can be done with it on the picture
export const SheetCover = ({ cover, pending, store, disabled, onPick, onDrop, onAlt, onRemove }: Props) => {
  const t = useTranslations('Editor.cover');
  const tPhoto = useTranslations('Editor.photo');
  const photo = usePhoto(store, pending);
  const [over, setOver] = useState(false);
  // The description is on the screen from the press on its badge until the focus leaves the cover
  const [inside, setInside] = useState(false);
  const description = useRef<HTMLInputElement>(null);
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
  const remove = () => {
    setInside(false);
    onRemove();
  };
  const shown = pending ?? cover?.src;

  if (!shown) {
    return disabled ? null : (
      <button type="button" className={`${styles.empty} t-body-md`} onClick={onPick} {...zone}>
        <IconPhoto size={iconSize} aria-hidden="true" />
        <span className={styles.onDesktop}>{t('add')}</span>
        <span className={styles.onPhone}>{t('addPhone')}</span>
      </button>
    );
  }

  return (
    <div className={styles.cover} {...zone} onBlur={(event) => event.currentTarget.contains(event.relatedTarget) || setInside(false)}>
      <div className={photoStyles.picture} data-stage={!disabled || undefined}>
        <Picture className={styles.image} src={shown} alt={cover?.alt ?? ''} size={pending ? undefined : cover?.size} fit="wide" missing={tPhoto('missing')} testId="cover" />
        {!disabled && cover && !pending && !inside && (
          <DescriptionBadge
            done={Boolean(cover.alt.trim())}
            data-missing={cover.alt.trim() ? undefined : 'cover'}
            onOpen={() => {
              flushSync(() => setInside(true));
              description.current?.focus();
            }}
          />
        )}
        {!disabled && (
          <span className={photoStyles.actions}>
            <Button type="button" size="compact-md" variant="default" onClick={onPick}>
              {t('change')}
            </Button>
            <ActionIcon type="button" variant="default" aria-label={t('remove')} title={t('remove')} onClick={remove}>
              <IconTrash size={iconSize} aria-hidden="true" />
            </ActionIcon>
          </span>
        )}
      </div>
      {photo?.status === 'uploading' && <Progress value={photo.percent} aria-label={t('uploading')} />}
      {photo?.status === 'error' && (
        <p role="alert" className={`${styles.failed} t-body-sm`}>
          {photo.message}
        </p>
      )}
      {cover && !pending && inside && !disabled && <TextInput ref={description} size="sm" aria-label={t('alt')} placeholder={t('altPlaceholder')} maxLength={limits.alt} value={cover.alt} onChange={(event) => onAlt(event.currentTarget.value)} />}
    </div>
  );
};
