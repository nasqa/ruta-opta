'use client';

import { Button, Skeleton } from '@mantine/core';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';
import { listVersions, readVersion, restoreVersion } from './actions';
import { CompareDialog } from './compare-dialog';
import type { RevisionItem, VersionText } from './dto';
import styles from './properties-panel.module.css';

type Props = {
  postId: string;
  // Saves what is typed first, so a restore starts from it and keeps it; null when it could not be saved
  settle: () => Promise<string | null>;
  onRestored: () => void;
};

export const HistorySection = ({ postId, settle, onRestored }: Props) => {
  const t = useTranslations('Editor.history');
  const errors = useTranslations('Editor.errors');
  const format = useFormatter();
  const [revisions, setRevisions] = useState<RevisionItem[] | 'loading' | null>(null);
  const [chosen, setChosen] = useState<{ id: string; revision: VersionText; current: VersionText } | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const load = async () => {
    setProblem(null);
    setRevisions('loading');
    await settle();
    const result = await listVersions({ id: postId }).catch(() => null);
    if (result?.status === 'ok') return setRevisions(result.revisions);
    setRevisions(null);
    setProblem(errors(result?.error ?? 'unavailable'));
  };
  const open = async (id: string) => {
    setProblem(null);
    const result = await readVersion({ id: postId, revisionId: id }).catch(() => null);
    if (result?.status === 'ok') return setChosen({ id, revision: result.revision, current: result.current });
    setProblem(errors(result?.error ?? 'unavailable'));
  };
  const restore = async (revisionId: string) => {
    setBusy(true);
    const version = await settle();
    const result = version ? await restoreVersion({ id: postId, version, revisionId }).catch(() => null) : null;
    setBusy(false);
    if (result?.status === 'ok') return onRestored();
    setProblem(errors(result?.error ?? 'unavailable'));
  };

  return (
    <section className={styles.section} aria-labelledby="history-title">
      <h2 id="history-title" className="t-title">
        {t('title')}
      </h2>
      {revisions === null && (
        <Button type="button" size="sm" variant="default" onClick={() => void load()}>
          {t('show')}
        </Button>
      )}
      {revisions === 'loading' && <Skeleton height="var(--space-8)" />}
      {Array.isArray(revisions) && revisions.length === 0 && <p className="t-body-sm">{t('empty')}</p>}
      {Array.isArray(revisions) && revisions.length > 0 && (
        <ul className={styles.list}>
          {revisions.map(({ id, kind, at, by }) => (
            <li key={id}>
              <button type="button" className={`${styles.version} t-body-sm`} onClick={() => void open(id)}>
                <span>{format.dateTime(new Date(at), { dateStyle: 'medium', timeStyle: 'short' })}</span>
                <span className={styles.quiet}>{by ? t('entry', { kind: t(`kinds.${kind}`), name: by }) : t(`kinds.${kind}`)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {problem && !chosen && (
        <p role="alert" className="t-body-sm">
          {problem}
        </p>
      )}
      <CompareDialog
        opened={chosen !== null}
        title={t('compare')}
        busy={busy}
        error={problem}
        onClose={() => setChosen(null)}
        sides={chosen && [{ name: t('this'), text: chosen.revision, action: { label: t('restore'), onClick: () => void restore(chosen.id) } }, { name: t('current'), text: chosen.current }]}
      />
    </section>
  );
};
