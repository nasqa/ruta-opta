'use client';

import { Button, Image, Progress, TextInput } from '@mantine/core';
import { type NodeViewProps, NodeViewWrapper } from '@tiptap/react';
import { useTranslations } from 'next-intl';
import { limits } from './constants';
import { usePhoto, usePhotoTools } from './photo-context';
import styles from './photo-node.module.css';

// A picture on the sheet: the photo, and right under it what goes with it. The description and the caption are the node's own attributes, so they travel, undo
// and save with the text. Tab goes from the text to these fields; Enter in one goes back to the text
export const PhotoNode = ({ node, editor, selected, updateAttributes, deleteNode, getPos }: NodeViewProps) => {
  const t = useTranslations('Editor.photo');
  const { store, sourceOf, coverId, setCover } = usePhotoTools();
  // Only a file of this page has an address in the document; any other one is not a picture of ours
  const src = String(node.attrs.src ?? '').startsWith('blob:') ? String(node.attrs.src) : '';
  const photo = usePhoto(store, src || null);
  const mediaId = String(node.attrs.mediaId ?? (photo?.status === 'ready' ? photo.image.mediaId : '')) || null;
  const alt = String(node.attrs.alt ?? '');
  const caption = String(node.attrs.caption ?? '');
  const shown = (photo && src) || (mediaId ? sourceOf(mediaId) : undefined);
  const backToText = () => {
    const at = getPos();
    if (typeof at === 'number') editor.chain().focus(at + node.nodeSize + 1).run();
  };

  return (
    <NodeViewWrapper as="figure" className={styles.photo} data-selected={selected || undefined}>
      <div data-drag-handle contentEditable={false}>
        <Image className={styles.image} src={shown} alt={alt} data-media-id={mediaId ?? undefined} draggable={false} />
      </div>
      <div className={styles.fields} contentEditable={false}>
        {photo?.status === 'uploading' && <Progress value={photo.percent} aria-label={t('uploading')} />}
        {photo?.status === 'error' && (
          <p role="alert" className={`${styles.failed} t-body-sm`}>
            {photo.message}
            <Button type="button" size="compact-sm" variant="default" onClick={() => void store.retry(src)}>
              {t('retry')}
            </Button>
          </p>
        )}
        <TextInput
          size="sm"
          aria-label={t('alt')}
          placeholder={t('altPlaceholder')}
          maxLength={limits.alt}
          value={alt}
          disabled={!editor.isEditable}
          data-photo-alt=""
          onChange={(event) => updateAttributes({ alt: event.currentTarget.value })}
          onKeyDown={(event) => event.key === 'Enter' && backToText()}
        />
        <TextInput
          size="sm"
          variant="unstyled"
          classNames={{ input: styles.caption }}
          aria-label={t('caption')}
          placeholder={t('captionPlaceholder')}
          maxLength={limits.caption}
          value={caption}
          disabled={!editor.isEditable}
          onChange={(event) => updateAttributes({ caption: event.currentTarget.value || null })}
          onKeyDown={(event) => event.key === 'Enter' && backToText()}
        />
        {editor.isEditable && (
          <span className={styles.actions}>
            <Button type="button" size="compact-sm" variant="default" disabled={!mediaId || mediaId === coverId} onClick={() => mediaId && shown && setCover({ mediaId, src: shown, alt })}>
              {mediaId && mediaId === coverId ? t('isCover') : t('useAsCover')}
            </Button>
            <Button type="button" size="compact-sm" variant="default" onClick={deleteNode}>
              {t('remove')}
            </Button>
          </span>
        )}
      </div>
    </NodeViewWrapper>
  );
};
