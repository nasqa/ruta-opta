'use client';

import { Button, Image, Modal, Radio } from '@mantine/core';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { type WithdrawReason, withdrawReasons } from './constants';
import type { WithdrawResult, WithdrawableImage } from './dto';
import dialog from './dialog.module.css';
import styles from './properties-panel.module.css';

type Props = {
  images: WithdrawableImage[];
  postId: string;
  action: (input: unknown) => Promise<WithdrawResult>;
  // Saves what is typed first, so the draft the server rewrites is the one on the screen; false when it could not be saved
  settle: () => Promise<boolean>;
  // The server rewrote the draft: the screen starts over from it
  onWithdrawn: (result: Extract<WithdrawResult, { status: 'ok' }>) => void;
};

// For editors: takes one picture out for good (someone who appears in it asked, or any other reason). It lists what the
// post's draft and live revision show, asks why (a code, never free text: it is kept in the audit trail) and says plainly that it cannot be undone
export const ImageWithdraw = ({ images, postId, action, settle, onWithdrawn }: Props) => {
  const t = useTranslations('Editor.withdraw');
  const errors = useTranslations('Editor.errors');
  const [chosen, setChosen] = useState<WithdrawableImage | null>(null);
  const [reason, setReason] = useState<WithdrawReason>('consent_withdrawn');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  if (images.length === 0) return null;

  const close = () => {
    if (busy) return;
    setChosen(null);
    setProblem(null);
  };
  const confirm = async () => {
    if (!chosen || busy) return;
    setBusy(true);
    setProblem(null);
    const result = (await settle()) ? await action({ postId, mediaId: chosen.mediaId, reason }).catch((): WithdrawResult => ({ status: 'error', error: 'unavailable' })) : ({ status: 'error', error: 'unavailable' } as const);
    setBusy(false);
    if (result.status === 'error') return setProblem(errors(result.error));
    setChosen(null);
    onWithdrawn(result);
  };

  return (
    <section className={styles.section} aria-labelledby="withdraw-title">
      <h2 id="withdraw-title" className="t-title">
        {t('title')}
      </h2>
      <ul className={styles.list}>
        {images.map((image) => (
          <li key={image.mediaId} className={styles.author}>
            <span className={styles.row}>
              {/* The picture is shown at the desk's private address, so a thumbnail never reaches the public site's cache */}
              <Image className={styles.thumb} src={image.src} alt="" loading="lazy" />
              <span className="t-body-sm">{image.alt}</span>
            </span>
            <Button type="button" size="compact-sm" variant="default" onClick={() => setChosen(image)} aria-label={t('openLabel', { alt: image.alt })}>
              {t('open')}
            </Button>
          </li>
        ))}
      </ul>
      <Modal opened={chosen !== null} onClose={close} centered title={t('dialogTitle')}>
        <div className={dialog.body}>
          <p className="t-body-md">{t('dialogText')}</p>
          <Radio.Group label={t('reason.label')} value={reason} onChange={(value) => setReason(withdrawReasons.find((each) => each === value) ?? 'other')}>
            <div className={dialog.body}>
              {withdrawReasons.map((each) => (
                <Radio key={each} value={each} label={t(`reason.${each}`)} />
              ))}
            </div>
          </Radio.Group>
          {problem && (
            <p role="alert" className={`${dialog.alert} t-body-md`}>
              {problem}
            </p>
          )}
          <div className={dialog.row}>
            <Button type="button" loading={busy} onClick={() => void confirm()}>
              {t('confirm')}
            </Button>
            <Button type="button" variant="default" disabled={busy} onClick={close}>
              {t('cancel')}
            </Button>
          </div>
        </div>
      </Modal>
    </section>
  );
};
