'use client';

import { Button, Progress, TextInput } from '@mantine/core';
import { type NodeViewProps, NodeViewWrapper } from '@tiptap/react';
import { useLocale, useTranslations } from 'next-intl';
import { type FocusEvent, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ActionsMenu } from './actions-menu';
import { limits } from './constants';
import { DescriptionBadge } from './description-badge';
import { usePhoto, usePhotoTools } from './photo-context';
import styles from './photo-node.module.css';
import { Picture } from './picture';

// A picture on the sheet. At rest it is the photo and its caption, as the reader gets it, and a badge that says whether it has a description. Chosen, it shows what goes
// with it. The description and the caption are the node's own attributes, so they travel, undo and save with the text. Enter in one goes back to the text
export const PhotoNode = ({ node, editor, selected, updateAttributes, getPos }: NodeViewProps) => {
  const t = useTranslations('Editor.photo');
  // The controls are the page's, inside a text that says its own language
  const locale = useLocale();
  const { store, imageOf, coverId, setCover, actions } = usePhotoTools();
  // Writing in a field changes the node, and the text's own selection leaves it: the focus tells that the photo is still being worked on
  const [inside, setInside] = useState(false);
  const description = useRef<HTMLInputElement>(null);
  const captionField = useRef<HTMLInputElement>(null);
  // The press on what opens the fields (`data-opens`) is not over when the focus arrives: it stays there until the click
  const active = editor.isEditable && (selected || inside);
  // Only a file of this page has an address in the document; any other one is not a picture of ours
  const src = String(node.attrs.src ?? '').startsWith('blob:') ? String(node.attrs.src) : '';
  const photo = usePhoto(store, src || null);
  const mediaId = String(node.attrs.mediaId ?? (photo?.status === 'ready' ? photo.image.mediaId : '')) || null;
  const alt = String(node.attrs.alt ?? '');
  const caption = String(node.attrs.caption ?? '');
  const stored = mediaId ? imageOf(mediaId) : undefined;
  const shown = (photo && src) || stored?.src;
  // A photo just dropped says its own size as soon as the browser has read it
  const size = photo?.status === 'ready' ? { width: photo.image.width, height: photo.image.height } : photo ? undefined : stored?.size;
  const isCover = Boolean(mediaId) && mediaId === coverId;
  const backToText = () => {
    const at = getPos();
    if (typeof at === 'number') editor.chain().focus(at + node.nodeSize + 1).run();
  };
  // The field is on the screen before the press ends: iOS opens its keyboard only then
  const open = (field: typeof description) => {
    flushSync(() => setInside(true));
    field.current?.focus();
  };
  // What moves, copies or takes it out works on what is selected in the text
  const onThis = (run: () => void) => () => {
    const at = getPos();
    if (typeof at === 'number') editor.commands.setNodeSelection(at);
    run();
  };

  return (
    <NodeViewWrapper lang={locale} as="figure" className={styles.photo} data-selected={active || undefined} onFocus={(event: FocusEvent<HTMLElement>) => event.target.closest('[data-opens]') || setInside(true)} onBlur={(event: FocusEvent<HTMLElement>) => event.currentTarget.contains(event.relatedTarget) || setInside(false)}>
      <div className={styles.picture} contentEditable={false} data-stage={editor.isEditable || undefined}>
        <Picture className={styles.image} src={shown} alt={alt} size={size} fit="own" missing={t('missing')} mediaId={mediaId ?? undefined} handle />
        {editor.isEditable && !active && <DescriptionBadge done={Boolean(alt.trim())} data-missing={alt.trim() ? undefined : 'photo'} onOpen={() => open(description)} />}
        {active && (
          // Safari gives no focus to a button that is pressed: the field would lose it to nothing, and the photo would close before the press is over
          <span className={styles.actions} onMouseDown={(event) => event.preventDefault()}>
            <Button type="button" size="compact-md" variant="default" disabled={!mediaId || isCover} onClick={() => mediaId && shown && setCover({ mediaId, src: shown, alt, size })}>
              {isCover ? t('isCover') : t('useAsCover')}
            </Button>
            <ActionsMenu name={t('more')} variant="default" groups={[actions.map((action) => ({ ...action, label: action.id === 'delete' ? t('remove') : action.label, run: onThis(action.run) }))]} />
          </span>
        )}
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
        {active ? (
          <>
            <TextInput
              ref={description}
              size="sm"
              aria-label={t('alt')}
              placeholder={t('altPlaceholder')}
              maxLength={limits.alt}
              value={alt}
              onChange={(event) => updateAttributes({ alt: event.currentTarget.value })}
              onKeyDown={(event) => event.key === 'Enter' && backToText()}
            />
            <TextInput
              ref={captionField}
              size="sm"
              variant="unstyled"
              classNames={{ input: styles.caption }}
              aria-label={t('caption')}
              placeholder={t('captionPlaceholder')}
              maxLength={limits.caption}
              value={caption}
              onChange={(event) => updateAttributes({ caption: event.currentTarget.value || null })}
              onKeyDown={(event) => event.key === 'Enter' && backToText()}
            />
          </>
        ) : (
          caption && (
            <button type="button" data-opens className={`${styles.words} t-body-sm`} disabled={!editor.isEditable} onClick={() => open(captionField)}>
              {caption}
            </button>
          )
        )}
      </div>
    </NodeViewWrapper>
  );
};
