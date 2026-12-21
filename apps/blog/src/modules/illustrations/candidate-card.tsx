'use client';

import { Button, TextInput } from '@mantine/core';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import type { PanelCandidate } from './panel-state';
import styles from './candidate-card.module.css';

type Props = {
  candidate: PanelCandidate;
  postId: string;
  number: number;
  canReview: boolean;
  busy: boolean;
  action: (formData: FormData) => void;
};

// One proposal: its picture, what it shows, where it stands and, for a render that worked, the form to choose it, describe it and (for an
// editor) mark it reviewed. The description is controlled so a failed save keeps what was typed; a saved one remounts the card with the new text
export const CandidateCard = ({ candidate, postId, number, canReview, busy, action }: Props) => {
  const t = useTranslations('Illustrations');
  const [alt, setAlt] = useState(candidate.alt);
  const { status, chosen, reviewed } = candidate;

  return (
    <li className={styles.card} data-chosen={chosen || undefined}>
      <figure className={styles.figure}>
        <div className={styles.frame} data-purpose={candidate.purpose}>
          {candidate.previewUrl ? (
            // A private, actor-checked route: the optimizer would fetch it without the session, so the picture goes through as it is
            <Image src={candidate.previewUrl} alt={t('candidate.alt', { number })} className={styles.image} fill sizes="(min-width: 48em) 30vw, 100vw" unoptimized />
          ) : (
            <p className={`${styles.none} t-body-sm`}>{t('candidate.noImage')}</p>
          )}
        </div>
        <figcaption lang="en" className="t-caption">
          {candidate.concept.subject}
        </figcaption>
      </figure>
      <p className={`${styles.badges} t-body-sm`}>
        {chosen && <span className={styles.badge}>{t('candidate.chosen')}</span>}
        {chosen && <span className={styles.badge}>{t(reviewed ? 'candidate.reviewed' : 'candidate.unreviewed')}</span>}
        {status !== 'succeeded' && <span className={styles.badge}>{t(`candidate.status.${status}`)}</span>}
      </p>
      {status === 'deferred' && <p className="t-body-sm">{t('candidate.deferred')}</p>}
      {status === 'failed' && <p className="t-body-sm">{t('candidate.failed')}</p>}
      {status === 'succeeded' && (
        <form action={action} className={styles.form}>
          <input type="hidden" name="postId" value={postId} />
          <input type="hidden" name="generationId" value={candidate.id} />
          {/* What this card shows as the saved description: a review is bound to it, so one made after someone else's change is refused */}
          <input type="hidden" name="shownAlt" value={candidate.alt} />
          <TextInput name="alt" value={alt} onChange={(event) => setAlt(event.currentTarget.value)} label={t('alt.label')} description={t('alt.hint')} maxLength={300} autoComplete="off" />
          <div className={styles.buttons}>
            <Button type="submit" name="intent" value="choose" disabled={busy} variant={chosen ? 'default' : 'filled'}>
              {t(chosen ? 'actions.save' : 'actions.choose')}
            </Button>
            {canReview && chosen && !reviewed && (
              <Button type="submit" name="intent" value="review" disabled={busy}>
                {t('actions.review')}
              </Button>
            )}
          </div>
          {chosen && !canReview && <p className="t-body-sm">{t('alt.reviewAgain')}</p>}
        </form>
      )}
    </li>
  );
};
