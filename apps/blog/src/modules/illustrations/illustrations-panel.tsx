'use client';

import { Button, Skeleton } from '@mantine/core';
import { useTranslations } from 'next-intl';
import { useActionState, useState } from 'react';
import { illustrationsAction } from './actions';
import { CandidateCard } from './candidate-card';
import type { PanelCandidate, PanelState } from './panel-state';
import { type Purpose, conceptCount, purposes } from './types';
import styles from './illustrations-panel.module.css';

// Batches in the order they were made, so "Tanda 2" stays "Tanda 2"; the newest is shown first
const batchesOf = (candidates: PanelCandidate[]) => {
  const ordered = [...new Map(candidates.map((candidate) => [candidate.batch, candidate.batch])).keys()];

  return ordered.map((batch, index) => ({ batch, number: index + 1, items: candidates.filter((candidate) => candidate.batch === batch).sort((a, b) => a.position - b.position) })).reverse();
};

// The editor's illustrations: ask for three proposals for the cover or for a section, see them, choose one, describe it, and (an editor)
// mark it reviewed. One action drives it and answers with the next state, so a failure keeps what is on screen. Mobile first: one column,
// then three side by side
export const IllustrationsPanel = ({ initial }: { initial: PanelState }) => {
  const t = useTranslations('Illustrations');
  const [state, run, pending] = useActionState(illustrationsAction, initial);
  const [requesting, setRequesting] = useState<Purpose | null>(null);
  const submit = (formData: FormData) => {
    const purpose = purposes.find((known) => known === formData.get('purpose'));
    setRequesting(formData.get('intent') === 'request' ? (purpose ?? null) : null);
    run(formData);
  };
  const { usage } = state;

  return (
    <div className={styles.panel} aria-busy={pending}>
      <header className={styles.head}>
        <h2 className="t-heading-md">{t('title')}</h2>
        <p className="t-body-md">{t('intro')}</p>
        <p className="t-body-sm">{usage.globalExhausted ? t('globalExhausted') : t('usage', { used: usage.author.used, cap: usage.author.cap })}</p>
      </header>
      {state.error && (
        <p role="alert" className={`${styles.alert} t-body-md`}>
          {t(`errors.${state.error}`)}
        </p>
      )}
      {state.notice && !state.error && (
        <p role="status" className={`${styles.status} t-body-md`}>
          {t(`notices.${state.notice}`)}
        </p>
      )}
      {purposes.map((purpose) => {
        const batches = batchesOf(state.candidates.filter((candidate) => candidate.purpose === purpose));

        return (
          <section key={purpose} aria-labelledby={`illustrations-${purpose}`} className={styles.section}>
            <h3 id={`illustrations-${purpose}`} className="t-heading-sm">
              {t(`purposes.${purpose}.title`)}
            </h3>
            <form action={submit} className={styles.request}>
              <input type="hidden" name="intent" value="request" />
              <input type="hidden" name="postId" value={state.postId} />
              <input type="hidden" name="purpose" value={purpose} />
              <Button type="submit" disabled={pending} variant={batches.length > 0 ? 'default' : 'filled'}>
                {t(batches.length > 0 ? `purposes.${purpose}.more` : `purposes.${purpose}.request`)}
              </Button>
            </form>
            {pending && requesting === purpose && (
              <ol className={styles.batch} aria-hidden="true">
                {Array.from({ length: conceptCount }, (_, index) => (
                  <li key={index} className={styles.waiting}>
                    <Skeleton className={styles.waitingImage} data-purpose={purpose} />
                    <Skeleton height="var(--space-4)" />
                    <Skeleton height="var(--control-height-lg)" />
                  </li>
                ))}
              </ol>
            )}
            {batches.length === 0 && !(pending && requesting === purpose) && <p className="t-body-md">{t(`purposes.${purpose}.empty`)}</p>}
            {batches.map(({ batch, number, items }) => (
              <div key={batch} className={styles.group}>
                <h4 className="t-title">{t('batch', { number })}</h4>
                <ol className={styles.batch}>
                  {items.map((candidate) => (
                    <CandidateCard
                      key={`${candidate.id}:${candidate.alt}:${candidate.chosen}`}
                      candidate={candidate}
                      postId={state.postId}
                      number={candidate.position + 1}
                      canReview={state.canReview}
                      busy={pending}
                      action={submit}
                    />
                  ))}
                </ol>
              </div>
            ))}
          </section>
        );
      })}
    </div>
  );
};
