import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { Skeleton } from '@mantine/core';
import { redirect } from '@/i18n/navigation';
import { IllustrationsPanel } from '@/modules/illustrations';
import { loadIllustrationsPanel } from '@/modules/illustrations/server';
import { PlainBar } from '../../../../../_components/plain-bar';
import { getActor } from '@/shared/auth/actor';
import { paths } from '@/shared/paths';
import styles from './page.module.css';

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations('Illustrations');

  return { title: t('pageTitle'), robots: { index: false, follow: false } };
};

const IllustrationsContent = async ({ params }: { params: PageProps<'/[locale]/blog/desk/[id]/illustrations'>['params'] }) => {
  const [{ id }, locale, t, actor] = await Promise.all([params, getLocale(), getTranslations('Illustrations'), getActor()]);
  if (!actor) return redirect({ href: { pathname: '/blog/sign-in', query: { next: paths.deskIllustrations(locale, id) } }, locale });
  // The feature off, a post that is not this person's and one that does not exist all look the same
  const panel = await loadIllustrationsPanel(id);
  if (!panel) notFound();
  const { Illustrations } = await getMessages();

  return (
    <>
      <h1 className="t-display-md">{t('pageTitle')}</h1>
      <NextIntlClientProvider messages={{ Illustrations }}>
        <IllustrationsPanel initial={panel} />
      </NextIntlClientProvider>
    </>
  );
};

const IllustrationsSkeleton = () => (
  <div className={styles.skeleton} aria-hidden="true">
    <Skeleton height="var(--space-7)" />
    <Skeleton height="var(--space-10)" />
    <Skeleton height="var(--control-height-lg)" />
  </div>
);

// Reads the session, so it renders per request behind a Suspense boundary. The desk's post editor mounts the same panel (see
// modules/illustrations/index.ts); this page is its own address, for a link and for the e2e
const IllustrationsPage = ({ params }: PageProps<'/[locale]/blog/desk/[id]/illustrations'>) => (
  <>
    <PlainBar />
    <main className={styles.page}>
      <Suspense fallback={<IllustrationsSkeleton />}>
        <IllustrationsContent params={params} />
      </Suspense>
    </main>
  </>
);

export default IllustrationsPage;
