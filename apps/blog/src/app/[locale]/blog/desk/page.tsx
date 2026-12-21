import type { Metadata } from 'next';
import { getFormatter, getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { Button, Skeleton } from '@mantine/core';
import { redirect } from '@/i18n/navigation';
import { type DeskItem } from '@/modules/editor';
import { listDesk } from '@/modules/editor/server';
import { getActor } from '@/shared/auth/actor';
import { can } from '@/shared/auth/policy';
import { paths } from '@/shared/paths';
import styles from './page.module.css';

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations('Desk');

  return { title: t('title'), robots: { index: false, follow: false } };
};

const Items = async ({ items, empty }: { items: DeskItem[]; empty: string }) => {
  const [locale, t, format] = await Promise.all([getLocale(), getTranslations('Desk'), getFormatter()]);
  if (items.length === 0) return <p className="t-body-md">{empty}</p>;

  return (
    <ul className={styles.list}>
      {items.map((item) => {
        const when = format.dateTime(new Date(item.updatedAt), { dateStyle: 'medium', timeStyle: 'short' });
        const status = t(`status.${item.status}`);

        return (
          <li key={item.id} className={styles.item}>
            <p className="t-title">
              <a href={paths.deskPost(locale, item.id)}>{item.title || t('untitled')}</a>
            </p>
            <p className="t-body-sm">{item.bylines.length > 0 ? t('metaBy', { status, date: when, names: item.bylines.join(', ') }) : t('meta', { status, date: when })}</p>
          </li>
        );
      })}
    </ul>
  );
};

const DeskContent = async () => {
  const [locale, t, actor] = await Promise.all([getLocale(), getTranslations('Desk'), getActor()]);
  if (!actor) return redirect({ href: { pathname: '/blog/sign-in', query: { next: paths.desk(locale) } }, locale });
  const lists = await listDesk();
  // A reader has no desk: the same 404 as a path that does not exist
  if (!lists) notFound();

  return (
    <>
      <header className={styles.head}>
        <h1 className="t-display-md">{t('title')}</h1>
        <p className="t-body-lg">{t('intro')}</p>
        <div className={styles.actions}>
          <Button component="a" href={paths.deskNew(locale)}>
            {t('new')}
          </Button>
          {can(actor, 'team:view') && (
            <Button component="a" href={paths.deskTeam(locale)} variant="default">
              {t('team')}
            </Button>
          )}
        </div>
      </header>
      {lists.queue && (
        <section aria-labelledby="queue" className={styles.section}>
          <h2 id="queue" className="t-heading-sm">
            {t('queue.title')}
          </h2>
          <Items items={lists.queue} empty={t('queue.empty')} />
        </section>
      )}
      <section aria-labelledby="mine" className={styles.section}>
        <h2 id="mine" className="t-heading-sm">
          {t('mine.title')}
        </h2>
        <Items items={lists.mine} empty={t('mine.empty')} />
      </section>
    </>
  );
};

const DeskSkeleton = () => (
  <div className={styles.skeleton} aria-hidden="true">
    <Skeleton height="var(--space-7)" />
    <Skeleton height="var(--space-10)" />
    <Skeleton height="var(--space-10)" />
  </div>
);

// Reads the session, so it renders per request behind a Suspense boundary. What the lists hold is decided in the data layer, by who is asking
const DeskPage = () => (
  <div className={styles.page}>
    <Suspense fallback={<DeskSkeleton />}>
      <DeskContent />
    </Suspense>
  </div>
);

export default DeskPage;
