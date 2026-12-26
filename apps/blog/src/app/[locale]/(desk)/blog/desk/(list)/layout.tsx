import { getLocale, getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { Skeleton } from '@mantine/core';
import { IconUser } from '@tabler/icons-react';
import { getMyAccount } from '@/modules/accounts/server';
import { LanguageSwitch, ThemeSwitch } from '@/modules/site-shell';
import { getActor } from '@/shared/auth/actor';
import { can } from '@/shared/auth/policy';
import { paths } from '@/shared/paths';
import { DeskNav } from './_components/desk-nav';
import styles from './layout.module.css';

// What the bar offers depends on who is looking: nothing for a visitor or a reader, who get no desk either
const Bar = async () => {
  const [locale, t, actor, account] = await Promise.all([getLocale(), getTranslations('Desk'), getActor(), getMyAccount()]);
  if (!actor || !account || !can(actor, 'post:create')) return null;

  const name = account.displayName ?? account.email;
  const items = [
    { href: paths.desk(locale), route: '/blog/desk', name: t('posts') },
    ...(can(actor, 'taxonomy:manage') ? [{ href: paths.deskLabels(locale), route: '/blog/desk/labels', name: t('labels') }] : []),
    ...(can(actor, 'team:view') ? [{ href: paths.deskTeam(locale), route: '/blog/desk/team', name: t('team') }] : []),
  ];

  return (
    <>
      <DeskNav label={t('title')} items={items} />
      <a className={`${styles.profile} t-label`} href={paths.account(locale)} aria-label={name}>
        <span>{name}</span>
        <IconUser size={20} aria-hidden="true" />
      </a>
    </>
  );
};

// The desk has no public header and no footer: it lives outside blog/layout.tsx, in its own route group
const ListLayout = ({ children }: { children: React.ReactNode }) => (
  <div className={styles.shell}>
    <header className={styles.bar}>
      <Suspense fallback={<Skeleton className={styles.waiting} />}>
        <Bar />
      </Suspense>
      <div className={styles.settings}>
        <LanguageSwitch />
        <ThemeSwitch />
      </div>
    </header>
    <main className={styles.main}>{children}</main>
  </div>
);

export default ListLayout;
