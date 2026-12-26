import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { Skeleton } from '@mantine/core';
import { listLabelNames } from '@/modules/editor/server';
import { paths } from '@/shared/paths';
import { deskActor } from '../../_components/desk-access';
import styles from '../page.module.css';
import { LabelRow } from './_components/label-row';
import list from './_components/labels.module.css';

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations('Labels');

  return { title: t('title'), robots: { index: false, follow: false } };
};

const LabelsContent = async () => {
  await deskActor(paths.deskLabels(await getLocale()));
  // Someone who may not name the labels gets the same 404 as a path that does not exist
  const [t, { Labels }, labels] = await Promise.all([getTranslations('Labels'), getMessages(), listLabelNames()]);
  if (!labels) notFound();

  return (
    <>
      <h1 className="story-title">{t('title')}</h1>
      {labels.length === 0 ? (
        <p className="t-body-md">{t('empty')}</p>
      ) : (
        <>
          <p className="t-body-md">{t('intro')}</p>
          <NextIntlClientProvider messages={{ Labels }}>
            <ul className={list.list} role="list">
              {labels.map((label) => (
                <LabelRow key={label.id} label={label} />
              ))}
            </ul>
          </NextIntlClientProvider>
        </>
      )}
    </>
  );
};

const LabelsSkeleton = () => (
  <div className={`${styles.page} ${styles.reads}`} aria-hidden="true">
    <Skeleton height="var(--space-7)" />
    <Skeleton height="var(--control-height-md)" />
    <Skeleton height="var(--space-9)" />
  </div>
);

// Reads the session, so it renders per request behind a Suspense boundary. The rule (editor or admin) is checked in the data layer
const LabelsPage = () => (
  <div className={`${styles.page} ${styles.reads}`}>
    <Suspense fallback={<LabelsSkeleton />}>
      <LabelsContent />
    </Suspense>
  </div>
);

export default LabelsPage;
