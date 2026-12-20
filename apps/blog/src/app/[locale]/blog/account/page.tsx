import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages, getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { Skeleton } from '@mantine/core';
import { Link } from '@/i18n/navigation';
import { SignOutButton } from '@/modules/accounts';
import { getMyAccount } from '@/modules/accounts/server';
import { paths } from '@/shared/paths';
import { DeleteAccount } from './_components/delete-account';
import styles from './page.module.css';

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations('Account');

  return { title: t('title'), robots: { index: false, follow: false } };
};

const AccountContent = async ({ searchParams }: { searchParams: PageProps<'/[locale]/blog/account'>['searchParams'] }) => {
  const [locale, t, query, account] = await Promise.all([getLocale(), getTranslations('Account'), searchParams, getMyAccount()]);

  if (!account) {
    // Sent here by the deletion itself: there is no session any more, and the person should hear that it worked
    const deleted = query.deleted === '1';

    return (
      <>
        <h1 className="t-display-md">{t('title')}</h1>
        <p className="t-body-lg">{deleted ? t('delete.done') : t('signInPrompt')}</p>
        <p className="t-body-md">
          {deleted ? <Link href="/blog">{t('delete.home')}</Link> : <Link href={{ pathname: '/blog/sign-in', query: { next: paths.account(locale) } }}>{t('signIn')}</Link>}
        </p>
      </>
    );
  }

  const { Account } = await getMessages();

  return (
    <>
      <h1 className="t-display-md">{t('title')}</h1>
      <dl className={styles.facts}>
        <div>
          <dt className="t-label">{t('email')}</dt>
          <dd className="t-body-lg">{account.email}</dd>
        </div>
        <div>
          <dt className="t-label">{t('role')}</dt>
          <dd className="t-body-lg">{t(`roles.${account.role}`)}</dd>
        </div>
        {account.handle && (
          <div>
            <dt className="t-label">{t('handle')}</dt>
            <dd className="t-body-lg">{t('profile', { name: account.displayName ?? account.handle, handle: account.handle })}</dd>
          </div>
        )}
      </dl>
      <div className={styles.actions}>
        <SignOutButton label={t('signOut')} to={paths.index(locale)} />
      </div>
      <section className={styles.danger} aria-labelledby="delete-title">
        <h2 id="delete-title" className="t-heading-sm">
          {t('delete.title')}
        </h2>
        <p className="t-body-md">{t('delete.text')}</p>
        <NextIntlClientProvider messages={{ Account }}>
          <DeleteAccount done={`${paths.account(locale)}?deleted=1`} />
        </NextIntlClientProvider>
      </section>
    </>
  );
};

const AccountSkeleton = () => (
  <div className={styles.skeleton} aria-hidden="true">
    <Skeleton height="var(--space-7)" />
    <Skeleton height="var(--space-8)" />
    <Skeleton height="var(--space-8)" />
  </div>
);

// Reads the session, so it renders per request behind a Suspense boundary (the shell around it is static)
const AccountPage = ({ searchParams }: PageProps<'/[locale]/blog/account'>) => (
  <article className={styles.page}>
    <Suspense fallback={<AccountSkeleton />}>
      <AccountContent searchParams={searchParams} />
    </Suspense>
  </article>
);

export default AccountPage;
