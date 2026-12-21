'use client';

import { Button, Checkbox, Drawer, Image, Skeleton } from '@mantine/core';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { previewOgCard } from './actions';
import styles from './post-editor.module.css';

type Props = {
  opened: boolean;
  onClose: () => void;
  postId: string;
  republish: boolean;
  everPublished: boolean;
  bylines: string[];
  topic: string | null;
  askPeople: boolean;
  busy: boolean;
  error: string | null;
  // Saves what is typed and resolves once the server holds it, so the card below is drawn from the saved text
  settled: () => Promise<boolean>;
  onConfirm: (peopleConfirmed: boolean) => void;
};

type Card = { status: 'loading' } | { status: 'ready'; dataUrl: string } | { status: 'failed' };

// Mounted only while the dialog is open, so every opening draws the card again from what was saved a moment ago
const CardPreview = ({ postId, settled }: Pick<Props, 'postId' | 'settled'>) => {
  const t = useTranslations('Editor.publish');
  const [card, setCard] = useState<Card>({ status: 'loading' });

  useEffect(() => {
    let current = true;
    void settled()
      .then((saved) => (saved ? previewOgCard({ id: postId }) : null))
      .then((result) => current && setCard(result?.status === 'ok' ? { status: 'ready', dataUrl: result.dataUrl } : { status: 'failed' }))
      .catch(() => current && setCard({ status: 'failed' }));

    return () => {
      current = false;
    };
  }, [postId, settled]);

  return (
    <div className={styles.card} aria-live="polite">
      <p className="t-title">{t('card')}</p>
      {card.status === 'loading' && <Skeleton className={styles.cardImage} aria-label={t('cardLoading')} />}
      {card.status === 'ready' && <Image className={styles.cardImage} src={card.dataUrl} alt="" />}
      {card.status === 'failed' && <p className="t-body-sm">{t('cardFailed')}</p>}
    </div>
  );
};

// What publishing does, said before it is done: the card people will see when it is shared, who signs it, where it goes, and, when a picture shows
// people, a box the editor ticks to say the written authorization is on file
export const PublishDialog = ({ opened, onClose, postId, republish, everPublished, bylines, topic, askPeople, busy, error, settled, onConfirm }: Props) => {
  const t = useTranslations('Editor.publish');
  const [people, setPeople] = useState(false);

  return (
    <Drawer opened={opened} onClose={busy ? () => undefined : onClose} position="bottom" size="auto" radius="lg" title={republish ? t('republishTitle') : t('title')}>
      <div className={styles.dialog}>
        <p className="t-body-md">{t('intro')}</p>
        <CardPreview postId={postId} settled={settled} />
        <dl className={styles.facts}>
          <dt className="t-title">{t('byline')}</dt>
          <dd className="t-body-md">{bylines.join(', ')}</dd>
          {topic && (
            <>
              <dt className="t-title">{t('topic')}</dt>
              <dd className="t-body-md">{topic}</dd>
            </>
          )}
          {!everPublished && (
            <>
              <dt className="t-title">{t('address')}</dt>
              <dd className="t-body-md">{t('addressFirst')}</dd>
            </>
          )}
        </dl>
        {askPeople && <Checkbox label={t('people')} checked={people} onChange={(event) => setPeople(event.currentTarget.checked)} />}
        {error && (
          <p role="alert" className={`${styles.alert} t-body-md`}>
            {error}
          </p>
        )}
        <div className={styles.row}>
          <Button type="button" loading={busy} disabled={askPeople && !people} onClick={() => onConfirm(people)}>
            {t('confirm')}
          </Button>
          <Button type="button" variant="default" onClick={onClose} disabled={busy}>
            {t('cancel')}
          </Button>
        </div>
      </div>
    </Drawer>
  );
};
