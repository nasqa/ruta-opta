import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages, getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { Skeleton } from '@mantine/core';
import { z } from 'zod';
import { listDesk, listTrash } from '@/modules/editor/server';
import { getSupportCounts } from '@/modules/reactions/server';
import { contentLocale } from '@/i18n/routing';
import { paths } from '@/shared/paths';
import { AskByline, deskActor } from '../_components/desk-access';
import { PostTable } from './_components/post-table';
import { spotOf } from './_components/spot';
import { parseView, saysView } from './_components/view';
import styles from './page.module.css';

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations('Desk');

  return { title: t('posts'), robots: { index: false, follow: false } };
};

const DeskContent = async ({ searchParams }: { searchParams: PageProps<'/[locale]/blog/desk'>['searchParams'] }) => {
  const locale = await getLocale();
  const actor = await deskActor(paths.desk(locale));
  if (!actor.authorId) return <AskByline />;
  const [{ Desk }, { deshacer, ...query }, desk, bin] = await Promise.all([getMessages(), searchParams, listDesk(), listTrash()]);
  const { items, beyond } = desk ?? { items: [], beyond: [] };
  const trash = bin ?? { items: [], beyond: 0 };
  const counts = await getSupportCounts(items.flatMap((item) => (item.publishedAt ? [item.id] : [])));
  const undo = z.uuid().safeParse(deshacer);

  return (
    // One clock for the server and the browser: a date said in relative words is the same in both
    <NextIntlClientProvider messages={{ Desk }} now={new Date()}>
      <PostTable
        items={items.map((item) => ({ ...item, support: item.publishedAt ? (counts.get(item.id) ?? 0) : null }))}
        beyond={beyond}
        initialView={parseView(query)}
        addressed={saysView(query)}
        initialSpot={spotOf(query)}
        trash={trash}
        links={{ write: paths.deskNew(locale), post: paths.deskPost(locale, 'id-placeholder'), live: paths.post(contentLocale, 'slug-placeholder') }}
        justTrashed={undo.success && trash.items.some((item) => item.id === undo.data) ? undo.data : null}
      />
    </NextIntlClientProvider>
  );
};

const DeskSkeleton = () => (
  <div className={styles.page} aria-hidden="true">
    <Skeleton height="var(--control-height-md)" />
    {Array.from({ length: 6 }, (_, index) => (
      <Skeleton key={index} height="var(--space-7)" />
    ))}
  </div>
);

// Reads the session, so it renders per request behind a Suspense boundary. What the list holds is decided in the data layer, by who is asking
const DeskPage = ({ searchParams }: PageProps<'/[locale]/blog/desk'>) => (
  <div className={`${styles.page} ${styles.fills}`}>
    <Suspense fallback={<DeskSkeleton />}>
      <DeskContent searchParams={searchParams} />
    </Suspense>
  </div>
);

export default DeskPage;
