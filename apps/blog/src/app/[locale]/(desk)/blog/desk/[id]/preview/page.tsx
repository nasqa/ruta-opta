import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { Button } from '@mantine/core';
import { z } from 'zod';
import { getVersion } from '@/modules/editor/server';
import { LanguageSwitch, ThemeSwitch } from '@/modules/site-shell';
import { paths } from '@/shared/paths';
import { deskActor } from '../../_components/desk-access';
import { SheetSkeleton } from '../../_components/sheet-skeleton';
import { VersionView } from '../_components/version-view';
import styles from './page.module.css';

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations('Editor.preview');

  return { title: t('title'), robots: { index: false, follow: false } };
};

// The draft as a reader would see it: the same checks and the same renderer as the public page, on what was saved last
const PreviewContent = async ({ params }: { params: PageProps<'/[locale]/blog/desk/[id]/preview'>['params'] }) => {
  const [locale, t, { id }] = await Promise.all([getLocale(), getTranslations('Editor.preview'), params]);
  await deskActor(paths.deskPreview(locale, id));
  if (!z.uuid().safeParse(id).success) notFound();
  const version = await getVersion(id, 'draft');
  if (!version) notFound();

  return (
    <>
      <header className={styles.bar}>
        <span className="t-body-sm">{t('title')}</span>
        <div className={styles.end}>
          <LanguageSwitch />
          <ThemeSwitch />
          <Button component="a" href={`${paths.deskPost(locale, id)}?editar=1`} variant="default">
            {t('back')}
          </Button>
        </div>
      </header>
      <VersionView version={version} />
    </>
  );
};

const PreviewPage = ({ params }: PageProps<'/[locale]/blog/desk/[id]/preview'>) => (
  <Suspense fallback={<SheetSkeleton />}>
    <PreviewContent params={params} />
  </Suspense>
);

export default PreviewPage;
