import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { Skeleton } from '@mantine/core';
import { redirect } from '@/i18n/navigation';
import { NewPostForm } from '@/modules/editor';
import { getActor } from '@/shared/auth/actor';
import { can } from '@/shared/auth/policy';
import { paths } from '@/shared/paths';
import styles from './page.module.css';

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations('Editor.new');

  return { title: t('title'), robots: { index: false, follow: false } };
};

const NewContent = async () => {
  const [locale, t, actor] = await Promise.all([getLocale(), getTranslations('Editor.new'), getActor()]);
  if (!actor) return redirect({ href: { pathname: '/blog/sign-in', query: { next: paths.deskNew(locale) } }, locale });
  if (!can(actor, 'post:create')) notFound();
  const { Editor } = await getMessages();

  return (
    <>
      <h1 className="t-display-md">{t('title')}</h1>
      <p className="t-body-lg">{t('intro')}</p>
      <NextIntlClientProvider messages={{ Editor: { new: Editor.new } }}>
        <NewPostForm />
      </NextIntlClientProvider>
    </>
  );
};

const NewPage = () => (
  <div className={styles.page}>
    <Suspense fallback={<Skeleton height="var(--space-10)" />}>
      <NewContent />
    </Suspense>
  </div>
);

export default NewPage;
