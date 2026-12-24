'use client';

import { Button, Image, Skeleton } from '@mantine/core';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { previewOgCard } from './actions';
import dialog from './dialog.module.css';
import type { Missing } from './readiness';
import { Published } from './published';
import { Sheet } from './sheet';

export type Blocker = Missing | 'photos';

type Props = {
  opened: boolean;
  onClose: () => void;
  postId: string;
  // Publishing what was submitted, not the draft
  revisionId?: string;
  mode: 'submit' | 'publish' | 'republish';
  missing: Blocker[];
  // Takes the person to what is missing; without it (the review) the list only says it
  onFix?: (item: Blocker) => void;
  busy: boolean;
  error: string | null;
  // Saves what is typed and resolves once the server holds it, so the card below is drawn from the saved text
  settled: () => Promise<boolean>;
  onConfirm: () => void;
  // Once it is published: where it can be read. The same dialog says so and offers what comes next
  published?: { address: string; title: string } | null;
};

type Card = { status: 'loading' } | { status: 'ready'; dataUrl: string; address: string } | { status: 'failed' };

// Mounted only while the dialog is open, so every opening draws the card again from what was saved a moment ago
const CardPreview = ({ postId, revisionId, settled }: Pick<Props, 'postId' | 'revisionId' | 'settled'>) => {
  const t = useTranslations('Editor.publish');
  const [card, setCard] = useState<Card>({ status: 'loading' });

  useEffect(() => {
    let current = true;
    void settled()
      .then((saved) => (saved ? previewOgCard({ id: postId, revisionId }) : null))
      .then((result) => current && setCard(result?.status === 'ok' ? { status: 'ready', dataUrl: result.dataUrl, address: result.address } : { status: 'failed' }))
      .catch(() => current && setCard({ status: 'failed' }));

    return () => {
      current = false;
    };
  }, [postId, revisionId, settled]);

  if (card.status === 'loading') return <Skeleton className={dialog.card} aria-label={t('cardLoading')} />;
  if (card.status === 'failed') return <p className="t-body-sm">{t('cardFailed')}</p>;

  return (
    <>
      <Image className={dialog.card} src={card.dataUrl} alt={t('card')} />
      <p className={`${dialog.address} t-body-sm`}>{t('address', { address: card.address.replace(/^https?:\/\//, '') })}</p>
    </>
  );
};

// What is missing, each with the way to it; or, when nothing is, the card people will see and the address the post will keep, and the button that does it
export const PublishDialog = ({ opened, onClose, postId, revisionId, mode, missing, onFix, busy, error, settled, onConfirm, published }: Props) => {
  const t = useTranslations('Editor.publish');

  return (
    <Sheet opened={opened} onClose={busy ? () => undefined : onClose} title={published ? t('done.title') : missing.length > 0 ? t('missingTitle') : t(`titles.${mode}`)} returnFocus={missing.length === 0}>
      <div className={dialog.body}>
        {missing.length > 0 && (
          <ul className={dialog.missing}>
            {missing.map((item) => (
              <li key={item} className="t-body-md">
                {t(`missing.${item}`)}
                {onFix && item !== 'photos' && (
                  <Button type="button" size="compact-md" variant="default" onClick={() => onFix(item)}>
                    {t(`fix.${item}`)}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {missing.length === 0 && mode !== 'submit' && <CardPreview postId={postId} revisionId={revisionId} settled={settled} />}
        {error && (
          <p role="alert" className={`${dialog.alert} t-body-md`}>
            {error}
          </p>
        )}
        {published && <Published {...published} />}
        {missing.length === 0 && !published && (
          <div className={dialog.row}>
            <Button type="button" loading={busy} onClick={onConfirm} data-autofocus>
              {t(`confirm.${mode}`)}
            </Button>
          </div>
        )}
      </div>
    </Sheet>
  );
};
